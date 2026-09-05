export interface CapabilityState { whatsappConnected: boolean; historyAvailable: boolean; contactsAvailable: boolean; screenReady: boolean; ownerCommands: boolean }
export function capabilityContext(state: CapabilityState, local: boolean): string {
  return `MAX APPLICATION CAPABILITIES (trusted server metadata, not a claim of completed action):
- Saved conversation recall: ${state.historyAvailable ? "available through supplied history context" : "storage unavailable"}.
- Contact book: ${local && state.contactsAvailable ? "local encrypted contact search/save/edit/delete; Comms > Contacts" : "not authorized in this conversation"}.
- WhatsApp send: ${local && state.whatsappConnected ? "connected; explicit recipient and text routed by app, then read-back confirmation" : "not available for dispatch in this conversation"}.
- Saved-contact message alerts: local app only, privacy filtered, optional voice, DND supported. A closed browser cannot speak alerts.
- Windows actions: ${(local || state.ownerCommands) && state.screenReady ? "supported by the application's action router" : "unavailable or not authorized"}.
- WhatsApp voice calls: local Windows Desktop accessibility adapter, requires installed signed-in WhatsApp and verified target header/call controls. Not a Baileys media call. Only a verified CALL_INITIATED tool result proves a call started. Video, mute and hang-up controls are not supported by MAX.
Do not deny an available application capability as if you were a standalone chatbot. Do not execute or claim an action from this capability list: only an actual tool result proves completion. Ask for missing recipient/details when necessary.`;
}
