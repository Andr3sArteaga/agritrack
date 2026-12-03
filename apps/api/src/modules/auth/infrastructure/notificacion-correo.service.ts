import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer, { type Transporter } from 'nodemailer';
import { esSesionDeRecuperacionSupabase } from '../domain/rules/tokens';

export interface ResultadoCorreo {
  enviado: boolean;
  detalle: string;
}

export interface ResultadoRecuperacionCorreo {
  enviado: boolean;
  proveedor: 'supabase' | 'gmail' | 'desarrollo';
  resetUrlDesarrollo?: string;
}

export interface UsuarioSupabaseVerificado {
  email: string;
  supabaseUserId: string;
}

interface ConfigGmail {
  user: string;
  pass: string;
  from: string;
}

interface ErrorSmtpDetalle {
  code?: string;
  responseCode?: number;
  command?: string;
  message: string;
}

function extraerDetalleErrorSmtp(error: unknown): ErrorSmtpDetalle {
  if (error instanceof Error) {
    const smtp = error as Error & {
      code?: unknown;
      responseCode?: unknown;
      command?: unknown;
    };
    return {
      code: typeof smtp.code === 'string' ? smtp.code : undefined,
      responseCode:
        typeof smtp.responseCode === 'number' ? smtp.responseCode : undefined,
      command: typeof smtp.command === 'string' ? smtp.command : undefined,
      message: smtp.message,
    };
  }
  return { message: String(error) };
}

@Injectable()
export class NotificacionCorreoService {
  private readonly logger = new Logger(NotificacionCorreoService.name);
  private transporterCache: {
    user: string;
    pass: string;
    transporter: Transporter;
  } | null = null;

  constructor(private readonly config: ConfigService) {}

  private obtenerFrontendUrl(): string {
    const explicit = this.config.get<string>('FRONTEND_URL')?.trim();
    if (explicit) {
      return explicit.replace(/\/+$/, '');
    }
    const corsOrigin = this.config.get<string>('CORS_ORIGIN')?.split(',')[0]?.trim();
    if (corsOrigin) {
      return corsOrigin.replace(/\/+$/, '');
    }
    return 'http://localhost:3000';
  }

  private obtenerSupabaseConfig(): {
    url: string | null;
    anonKey: string | null;
    serviceRoleKey: string | null;
  } {
    const url = this.config.get<string>('SUPABASE_URL')?.trim().replace(/\/+$/, '') || null;
    const anonKey = this.config.get<string>('SUPABASE_ANON_KEY')?.trim() || null;
    const serviceRoleKey =
      this.config.get<string>('SUPABASE_SERVICE_ROLE_KEY')?.trim() || null;
    return { url, anonKey, serviceRoleKey };
  }

  private obtenerConfigGmail(): ConfigGmail | null {
    const user = this.config.get<string>('GMAIL_USER')?.trim();
    const pass = this.config.get<string>('GMAIL_APP_PASSWORD')?.trim();
    if (!user || !pass) {
      return null;
    }

    const nombreBruto = this.config.get<string>('MAIL_FROM_NAME')?.trim();
    const nombreLimpio = nombreBruto?.replace(/"/g, '').trim() || 'AgriTrack';
    return {
      user,
      pass,
      from: `"${nombreLimpio}" <${user}>`,
    };
  }

  private obtenerTransporter(user: string, pass: string): Transporter {
    if (
      this.transporterCache &&
      this.transporterCache.user === user &&
      this.transporterCache.pass === pass
    ) {
      return this.transporterCache.transporter;
    }

    const transporter = nodemailer.createTransport({
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      auth: { user, pass },
    });
    this.transporterCache = { user, pass, transporter };
    return transporter;
  }

  private async enviarViaGmail(params: {
    to: string;
    subject: string;
    text: string;
    html: string;
    contexto: string;
  }): Promise<{ enviado: boolean; sinConfig: boolean }> {
    const gmail = this.obtenerConfigGmail();
    if (!gmail) {
      return { enviado: false, sinConfig: true };
    }

    try {
      const transporter = this.obtenerTransporter(gmail.user, gmail.pass);
      const info = await transporter.sendMail({
        from: gmail.from,
        to: params.to,
        subject: params.subject,
        text: params.text,
        html: params.html,
      });
      this.logger.log(
        `[GMAIL SMTP:${params.contexto}] Correo enviado a ${params.to} (messageId=${info.messageId ?? 'n/a'})`,
      );
      return { enviado: true, sinConfig: false };
    } catch (error) {
      const detalle = extraerDetalleErrorSmtp(error);
      const partes = [
        detalle.code ? `code=${detalle.code}` : null,
        detalle.responseCode !== undefined
          ? `smtpStatus=${detalle.responseCode}`
          : null,
        detalle.command ? `command=${detalle.command}` : null,
      ]
        .filter(Boolean)
        .join(' ');
      this.logger.error(
        `[GMAIL SMTP:${params.contexto}] Falló el envío a ${params.to} (remitente=${gmail.user}${partes ? ` ${partes}` : ''}): ${detalle.message}`,
      );
      return { enviado: false, sinConfig: false };
    }
  }

  private async asegurarUsuarioEnSupabase(
    supabaseUrl: string,
    serviceRoleKey: string,
    email: string,
    nombreCompleto?: string,
  ): Promise<void> {
    try {
      const res = await fetch(`${supabaseUrl}/auth/v1/admin/users`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${serviceRoleKey}`,
          apikey: serviceRoleKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email,
          email_confirm: true,
          user_metadata: nombreCompleto ? { nombre: nombreCompleto } : undefined,
        }),
      });
      if (!res.ok && res.status !== 422) {
        const body = await res.text();
        this.logger.warn(
          `No se pudo sincronizar usuario ${email} en Supabase Auth (${res.status}): ${body}`,
        );
      }
    } catch (error) {
      this.logger.warn(
        `Error al contactar Supabase Admin Users: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  async enviarCorreoAprobacion(
    email: string,
    nombreCompleto: string,
  ): Promise<ResultadoCorreo> {
    const mensaje =
      'Tu cuenta fue creada y aprobada con éxito. Por favor, ingresa al sistema utilizando los datos que registraste.';
    const { url: supabaseUrl, serviceRoleKey } = this.obtenerSupabaseConfig();

    if (supabaseUrl && serviceRoleKey) {
      await this.asegurarUsuarioEnSupabase(
        supabaseUrl,
        serviceRoleKey,
        email,
        nombreCompleto,
      );
    }

    const frontendUrl = this.obtenerFrontendUrl();
    const resultado = await this.enviarViaGmail({
      to: email,
      subject: 'Cuenta aprobada en AgriTrack',
      text: `Hola ${nombreCompleto},\n\n${mensaje}\n\nIngresar: ${frontendUrl}/login`,
      html: `<div style="font-family:sans-serif;color:#17211D;line-height:1.5">
            <h2 style="color:#004b36">¡Bienvenido a AgriTrack!</h2>
            <p>Hola <strong>${nombreCompleto}</strong>,</p>
            <p>${mensaje}</p>
            <p style="margin-top:20px">
              <a href="${frontendUrl}/login" style="display:inline-block;padding:12px 24px;border-radius:999px;background:#004b36;color:#ffffff;text-decoration:none;font-weight:bold">
                Ingresar a AgriTrack
              </a>
            </p>
          </div>`,
      contexto: 'aprobacion',
    });

    if (resultado.sinConfig) {
      this.logger.log(`[APROBACION DE CUENTA] Para: ${email} | Mensaje: ${mensaje}`);
      return {
        enviado: false,
        detalle:
          'Usuario aprobado. Configura GMAIL_USER y GMAIL_APP_PASSWORD para enviar la notificación por correo automáticamente.',
      };
    }

    if (!resultado.enviado) {
      return {
        enviado: false,
        detalle:
          'La cuenta se aprobó, pero no se pudo enviar el correo vía Gmail SMTP.',
      };
    }

    return {
      enviado: true,
      detalle: `Correo de aprobación enviado a ${email}.`,
    };
  }

  async enviarRecuperacionPassword(
    email: string,
    tokenFallback: string,
  ): Promise<ResultadoRecuperacionCorreo> {
    const frontendUrl = this.obtenerFrontendUrl();
    const redirectTo = `${frontendUrl}/restablecer-password`;
    const fallbackUrl = `${redirectTo}?token=${encodeURIComponent(tokenFallback)}`;

    const resultadoGmail = await this.enviarViaGmail({
      to: email,
      subject: 'Recuperación de contraseña - AgriTrack',
      text: `Recibimos una solicitud para restablecer tu contraseña en AgriTrack.\n\nAbre el siguiente enlace (válido por 30 minutos): ${fallbackUrl}`,
      html: `<div style="font-family:sans-serif;color:#17211D;line-height:1.5">
              <h2 style="color:#004b36">Recuperación de contraseña</h2>
              <p>Recibimos una solicitud para restablecer tu contraseña en AgriTrack.</p>
              <p style="margin-top:20px">
                <a href="${fallbackUrl}" style="display:inline-block;padding:12px 24px;border-radius:999px;background:#004b36;color:#ffffff;text-decoration:none;font-weight:bold">
                  Restablecer contraseña
                </a>
              </p>
              <p style="font-size:12px;color:#68736D">Si no solicitaste este cambio, puedes ignorar este mensaje.</p>
            </div>`,
      contexto: 'recuperacion',
    });

    if (resultadoGmail.enviado) {
      return { enviado: true, proveedor: 'gmail' };
    }

    const { url: supabaseUrl, anonKey, serviceRoleKey } =
      this.obtenerSupabaseConfig();
    const apiKeySupabase = anonKey || serviceRoleKey;

    if (supabaseUrl && apiKeySupabase) {
      if (serviceRoleKey) {
        await this.asegurarUsuarioEnSupabase(supabaseUrl, serviceRoleKey, email);
      }
      try {
        const res = await fetch(
          `${supabaseUrl}/auth/v1/recover?redirect_to=${encodeURIComponent(redirectTo)}`,
          {
            method: 'POST',
            headers: {
              apikey: apiKeySupabase,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ email }),
          },
        );
        if (res.ok) {
          return { enviado: true, proveedor: 'supabase' };
        }
        const body = await res.text();
        this.logger.warn(
          `Supabase recover respondió ${res.status} para ${email}: ${body}`,
        );
      } catch (error) {
        this.logger.warn(
          `Error en Supabase recover: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }

    // El enlace solo se muestra si el entorno se declara de desarrollo a proposito:
    // cualquier otro (demo, staging, produccion) lo entregaria a quien pida recuperar.
    const esDesarrollo = process.env.NODE_ENV === 'development';
    if (esDesarrollo) {
      this.logger.log(`[RECUPERACION DEV] Enlace para ${email}: ${fallbackUrl}`);
    } else {
      this.logger.warn(
        `No se pudo enviar el correo de recuperación a ${email}: configura Supabase o GMAIL_USER / GMAIL_APP_PASSWORD.`,
      );
    }
    return {
      enviado: false,
      proveedor: 'desarrollo',
      resetUrlDesarrollo: esDesarrollo ? fallbackUrl : undefined,
    };
  }

  async verificarTokenSupabase(
    accessToken: string,
  ): Promise<UsuarioSupabaseVerificado | null> {
    const { url: supabaseUrl, anonKey, serviceRoleKey } =
      this.obtenerSupabaseConfig();
    const apiKeySupabase = anonKey || serviceRoleKey;
    // Una sesion normal de Supabase (o una cuenta recien registrada) no autoriza
    // a cambiar la contraseña: solo la que nace de un enlace de recuperacion.
    if (!supabaseUrl || !apiKeySupabase || !esSesionDeRecuperacionSupabase(accessToken)) {
      return null;
    }

    try {
      const res = await fetch(`${supabaseUrl}/auth/v1/user`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          apikey: apiKeySupabase,
        },
      });
      if (!res.ok) {
        return null;
      }
      const data = (await res.json()) as { id?: string; email?: string };
      if (!data.email) {
        return null;
      }
      return {
        email: data.email,
        supabaseUserId: data.id ?? '',
      };
    } catch {
      return null;
    }
  }

  async actualizarPasswordSupabase(
    supabaseUserId: string,
    nuevaPassword: string,
  ): Promise<void> {
    const { url: supabaseUrl, serviceRoleKey } = this.obtenerSupabaseConfig();
    if (!supabaseUrl || !serviceRoleKey || !supabaseUserId) {
      return;
    }

    try {
      const res = await fetch(`${supabaseUrl}/auth/v1/admin/users/${supabaseUserId}`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${serviceRoleKey}`,
          apikey: serviceRoleKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ password: nuevaPassword }),
      });
      if (!res.ok) {
        const body = await res.text();
        this.logger.warn(
          `No se pudo actualizar contraseña en Supabase Auth (${res.status}): ${body}`,
        );
      }
    } catch (error) {
      this.logger.warn(
        `Error actualizando contraseña en Supabase Auth: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
