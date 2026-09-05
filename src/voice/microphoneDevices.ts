export interface MicrophoneCandidate { deviceId: string; label: string }

export const MICROPHONE_PREFERENCE_KEY = "max.preferredMicrophone";
export const MICROPHONE_PREFERENCE_EVENT = "max-microphone-preference-changed";

export function getPreferredMicrophoneId(): string {
  try { return localStorage.getItem(MICROPHONE_PREFERENCE_KEY) || ""; }
  catch { return ""; }
}

export function setPreferredMicrophoneId(deviceId: string): void {
  try {
    if (deviceId) localStorage.setItem(MICROPHONE_PREFERENCE_KEY, deviceId);
    else localStorage.removeItem(MICROPHONE_PREFERENCE_KEY);
  } catch { /* Device preference is optional. */ }
  window.dispatchEvent(new CustomEvent(MICROPHONE_PREFERENCE_EVENT, { detail: { deviceId } }));
}

const VIRTUAL_MIC = /(?:\bvirtual\b|stereo mix|voicemeeter|\bwo mic\b|vb-audio|audio cable|manycam|obs virtual)/i;

/** Honor an explicit saved choice. Otherwise retain a physical current device,
 * or prefer a physical microphone over a silent virtual routing endpoint. */
export function chooseMicrophoneDevice(devices: MicrophoneCandidate[], currentId = "", savedId = ""): string {
  if (savedId && devices.some(device => device.deviceId === savedId)) return savedId;
  const current = devices.find(device => device.deviceId === currentId);
  if (current && !VIRTUAL_MIC.test(current.label)) return current.deviceId;
  return devices.find(device => device.label && !VIRTUAL_MIC.test(device.label))?.deviceId
    || current?.deviceId
    || devices[0]?.deviceId
    || "";
}
