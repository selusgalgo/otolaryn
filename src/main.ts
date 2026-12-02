import './instrument';
import { BadRequestException, Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { SpanishExceptionFilter } from './shared/spanish-exception.filter';
import {
  flattenValidationMessages,
  translateValidationMessages,
} from './shared/validation-messages.util';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    // The WhatsApp Flows endpoint verifies Meta's HMAC over the exact bytes.
    rawBody: true,
  });
  // Don't advertise the framework (X-Powered-By: Express).
  app.disable('x-powered-by');
  warnAboutWeakSecrets();
  app.useGlobalFilters(new SpanishExceptionFilter());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      // Every DTO in this app relies on class-validator's own decorator
      // messages, which are English by default — translated here, in the
      // one place every validation failure passes through, instead of a
      // custom `message` on every decorator in every DTO (see
      // validation-messages.util.ts for why regex-matching the rendered
      // message, not reimplementing it, is the deliberate choice).
      exceptionFactory: (errors) =>
        new BadRequestException(
          translateValidationMessages(flattenValidationMessages(errors)),
        ),
    }),
  );
  const listenHost = process.env.MEDERI_LISTEN_HOST;
  if (listenHost) await app.listen(process.env.PORT ?? 3000, listenHost);
  else await app.listen(process.env.PORT ?? 3000);
}
// Loud at boot rather than silent in production. Not fatal: JWT_SECRET also
// derives the keys for the stored signing certificate and backup settings,
// so rotating it is an operation to plan, not something to force on a
// deploy.
function warnAboutWeakSecrets(): void {
  const logger = new Logger('Security');
  const jwtSecret = process.env.JWT_SECRET ?? '';
  if (jwtSecret.length < 32 || /change_me|ci_only/i.test(jwtSecret)) {
    logger.error(
      'JWT_SECRET is shorter than 32 characters or a placeholder. Generate one with `openssl rand -hex 32`.',
    );
  }
  if (!process.env.INTERNAL_API_SECRET) {
    logger.warn(
      'INTERNAL_API_SECRET is not set: X-Client-IP from any caller is trusted, so per-address limits and SEPA signing evidence can be spoofed. Set the same value in the API and web environments.',
    );
  }
}

void bootstrap();
