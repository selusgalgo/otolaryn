import {
  Body,
  Controller,
  HttpCode,
  Post,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import { VeraniaToolErrorFilter } from './verania-ia.filter';
import {
  VeraniaBookingDto,
  VeraniaCancelDto,
  VeraniaClinicDto,
  VeraniaPractitionersDto,
  VeraniaReplyDto,
  VeraniaSenderDto,
  VeraniaSlotsDto,
  VeraniaTypingDto,
} from './verania-ia.dto';
import { VeraniaIaService } from './verania-ia.service';
import { WhatsappTenantRouterGuard } from './whatsapp-tenant-router.controller';

/**
 * Tools of the «Verania» AI assistant. Same private gateway and credential as
 * the WhatsApp tenant router; every route is POST and answers 200 with
 * `ok:false` + `error` for expected refusals, so the model can read them.
 */
@Controller('integrations/verania-ia')
@UseGuards(WhatsappTenantRouterGuard)
@UseFilters(VeraniaToolErrorFilter)
export class VeraniaIaController {
  constructor(private readonly verania: VeraniaIaService) {}

  @Post('profesionales')
  @HttpCode(200)
  practitioners(@Body() body: VeraniaPractitionersDto) {
    return this.verania.listPractitioners(body);
  }

  @Post('aseguradoras')
  @HttpCode(200)
  insurers(@Body() body: VeraniaClinicDto) {
    return this.verania.listInsurers(body);
  }

  @Post('paciente')
  @HttpCode(200)
  patient(@Body() body: VeraniaSenderDto) {
    return this.verania.findPatient(body);
  }

  @Post('huecos')
  @HttpCode(200)
  slots(@Body() body: VeraniaSlotsDto) {
    return this.verania.findSlots(body);
  }

  @Post('citas')
  @HttpCode(200)
  book(@Body() body: VeraniaBookingDto) {
    return this.verania.book(body);
  }

  @Post('citas/consultar')
  @HttpCode(200)
  appointments(@Body() body: VeraniaSenderDto) {
    return this.verania.listAppointments(body);
  }

  @Post('citas/cancelar')
  @HttpCode(200)
  cancel(@Body() body: VeraniaCancelDto) {
    return this.verania.cancel(body);
  }

  @Post('responder')
  @HttpCode(200)
  reply(@Body() body: VeraniaReplyDto) {
    return this.verania.reply(body);
  }

  @Post('escribiendo')
  @HttpCode(200)
  typing(@Body() body: VeraniaTypingDto) {
    return this.verania.typing(body);
  }
}
