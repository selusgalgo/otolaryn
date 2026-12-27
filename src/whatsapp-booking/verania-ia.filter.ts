import {
  ArgumentsHost,
  BadRequestException,
  Catch,
  ExceptionFilter,
} from '@nestjs/common';
import type { Response } from 'express';

/**
 * The model reads tool answers, not HTTP statuses: a 400 reached Gemini as a
 * bare «Bad Request» and it went on to tell the patient the appointment was
 * confirmed. Invalid data is answered 200 with `ok:false` and what is wrong.
 */
@Catch(BadRequestException)
export class VeraniaToolErrorFilter implements ExceptionFilter {
  catch(exception: BadRequestException, host: ArgumentsHost) {
    const body = exception.getResponse() as { message?: string | string[] };
    const details = Array.isArray(body?.message)
      ? body.message.join('; ')
      : (body?.message ?? exception.message);
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(200)
      .json({
        ok: false,
        error: 'DATOS_NO_VALIDOS',
        mensaje: `La petición no es válida (${details}). Corrige los datos y vuelve a llamar a la herramienta. La cita NO se ha creado.`,
      });
  }
}
