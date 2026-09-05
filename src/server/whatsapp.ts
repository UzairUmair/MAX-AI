// Compatibility export for MAX modules that already import this path. The
// implementation now lives behind the provider-neutral messaging layer.
import { WhatsAppService } from "./messaging/whatsappService";
export { WhatsAppService };

declare global {
  var __maxWhatsAppService: WhatsAppService | undefined;
}

export const whatsAppService = globalThis.__maxWhatsAppService || new WhatsAppService();
globalThis.__maxWhatsAppService = whatsAppService;
