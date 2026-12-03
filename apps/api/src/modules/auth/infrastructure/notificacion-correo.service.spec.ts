// @nestjs/* v12 es ESM-only y Jest corre en CJS: se mockean decoradores y servicios.
const logMock = jest.fn();
const warnMock = jest.fn();
const errorMock = jest.fn();

jest.mock('@nestjs/common', () => ({
  Injectable: () => () => undefined,
  Logger: class {
    log(...args: unknown[]): void {
      logMock(...args);
    }
    warn(...args: unknown[]): void {
      warnMock(...args);
    }
    error(...args: unknown[]): void {
      errorMock(...args);
    }
  },
}));
jest.mock('@nestjs/config', () => ({ ConfigService: class {} }));

const sendMailMock = jest.fn();
const createTransportMock = jest.fn(() => ({
  sendMail: sendMailMock,
}));

jest.mock('nodemailer', () => ({
  __esModule: true,
  default: {
    createTransport: createTransportMock,
  },
}));

import { NotificacionCorreoService } from './notificacion-correo.service';

function crearServicio(env: Record<string, string | undefined>) {
  return new NotificacionCorreoService({
    get: (clave: string) => env[clave],
  } as never);
}

describe('NotificacionCorreoService (Nodemailer + Gmail SMTP)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('si faltan GMAIL_USER o GMAIL_APP_PASSWORD no intenta abrir transporte SMTP', async () => {
    const servicio = crearServicio({});
    const resultado = await servicio.enviarCorreoAprobacion(
      'invitado@ejemplo.com',
      'Carlos Gómez',
    );

    expect(createTransportMock).not.toHaveBeenCalled();
    expect(resultado.enviado).toBe(false);
    expect(resultado.detalle).toContain('GMAIL_USER');
  });

  it('envia correo de aprobacion por smtp.gmail.com:465 con from limpio', async () => {
    sendMailMock.mockResolvedValue({ messageId: '<msg-1@gmail.com>' });
    const servicio = crearServicio({
      GMAIL_USER: 'alertas@gmail.com',
      GMAIL_APP_PASSWORD: 'abcd efgh ijkl mnop',
      MAIL_FROM_NAME: 'AgriTrack AgroAn',
      FRONTEND_URL: 'https://agritrack-web-puce.vercel.app/',
    });

    const resultado = await servicio.enviarCorreoAprobacion(
      'operativo@gmail.com',
      'Luis Fernández',
    );

    expect(createTransportMock).toHaveBeenCalledWith({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      auth: {
        user: 'alertas@gmail.com',
        pass: 'abcd efgh ijkl mnop',
      },
    });
    expect(sendMailMock).toHaveBeenCalledWith(
      expect.objectContaining({
        from: '"AgriTrack AgroAn" <alertas@gmail.com>',
        to: 'operativo@gmail.com',
        subject: 'Cuenta aprobada en AgriTrack',
      }),
    );
    const llamada = sendMailMock.mock.calls[0][0] as { html: string; text: string };
    expect(llamada.html).toContain('https://agritrack-web-puce.vercel.app/login');
    expect(llamada.html).toContain('Luis Fernández');
    expect(resultado).toEqual({
      enviado: true,
      detalle: 'Correo de aprobación enviado a operativo@gmail.com.',
    });
  });

  it('usa "AgriTrack" por defecto en MAIL_FROM_NAME y envia recuperacion con proveedor gmail', async () => {
    sendMailMock.mockResolvedValue({ messageId: '<msg-2@gmail.com>' });
    const servicio = crearServicio({
      GMAIL_USER: 'alertas@gmail.com',
      GMAIL_APP_PASSWORD: 'secret-app-password',
      FRONTEND_URL: 'https://agritrack-web-puce.vercel.app',
    });

    const resultado = await servicio.enviarRecuperacionPassword(
      'usuario@otrodominio.com',
      'tok+123',
    );

    expect(sendMailMock).toHaveBeenCalledWith(
      expect.objectContaining({
        from: '"AgriTrack" <alertas@gmail.com>',
        to: 'usuario@otrodominio.com',
        subject: 'Recuperación de contraseña - AgriTrack',
      }),
    );
    const llamada = sendMailMock.mock.calls[0][0] as { html: string };
    expect(llamada.html).toContain(
      'https://agritrack-web-puce.vercel.app/restablecer-password?token=tok%2B123',
    );
    expect(resultado).toEqual({ enviado: true, proveedor: 'gmail' });
  });

  it('ante error SMTP loguea detalle sin exponer password y devuelve enviado=false', async () => {
    const errorAuth = Object.assign(new Error('Invalid login: 535-5.7.8'), {
      code: 'EAUTH',
      responseCode: 535,
      command: 'AUTH PLAIN',
    });
    sendMailMock.mockRejectedValue(errorAuth);
    const servicio = crearServicio({
      GMAIL_USER: 'alertas@gmail.com',
      GMAIL_APP_PASSWORD: 'mi-super-app-password',
    });

    const resultado = await servicio.enviarCorreoAprobacion(
      'destino@ejemplo.com',
      'Ana Pérez',
    );

    expect(resultado.enviado).toBe(false);
    expect(errorMock).toHaveBeenCalledTimes(1);
    const mensajeLog = String(errorMock.mock.calls[0][0]);
    expect(mensajeLog).toContain('code=EAUTH');
    expect(mensajeLog).toContain('smtpStatus=535');
    expect(mensajeLog).not.toContain('mi-super-app-password');
  });

  it('prioriza Gmail SMTP sobre Supabase en recuperacion para usar el enlace JWT propio', async () => {
    sendMailMock.mockResolvedValue({ messageId: '<msg-3@gmail.com>' });
    const fetchSpy = jest.fn();
    const fetchOriginal = globalThis.fetch;
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    try {
      const servicio = crearServicio({
        GMAIL_USER: 'agroanpg@gmail.com',
        GMAIL_APP_PASSWORD: 'app-pass-test',
        SUPABASE_URL: 'https://demo.supabase.co',
        SUPABASE_ANON_KEY: 'anon-key-test',
        FRONTEND_URL: 'https://agritrack-web-puce.vercel.app',
      });

      const resultado = await servicio.enviarRecuperacionPassword(
        'usuario@ejemplo.com',
        'jwt-propio-123',
      );

      expect(resultado).toEqual({ enviado: true, proveedor: 'gmail' });
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(sendMailMock).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'usuario@ejemplo.com',
          html: expect.stringContaining(
            'https://agritrack-web-puce.vercel.app/restablecer-password?token=jwt-propio-123',
          ),
        }),
      );
    } finally {
      globalThis.fetch = fetchOriginal;
    }
  });
});
