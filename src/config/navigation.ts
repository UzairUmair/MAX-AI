import type { NavScreen } from "../types";

export const NAV_GROUPS: { id: NavScreen; label: string; screens: { id: NavScreen; label: string }[] }[] = [
  { id: "hub", label: "Core", screens: [{ id: "hub", label: "Core Hub" }, { id: "activity", label: "Activity" }] },
  { id: "comms", label: "Comms", screens: [{ id: "comms", label: "WhatsApp" }, { id: "contacts", label: "Contacts" }, { id: "history", label: "Chat History" }] },
  { id: "memory", label: "Memory", screens: [{ id: "memory", label: "Memory Bank" }] },
  { id: "screen", label: "Control Center", screens: [{ id: "screen", label: "Screen Control" }, { id: "devices", label: "Device Fleet" }, { id: "media", label: "Math & Media" }] },
  { id: "rules", label: "Automations", screens: [{ id: "rules", label: "Rules" }] },
  { id: "settings", label: "Settings", screens: [{ id: "settings", label: "System & Voice" }, { id: "keys", label: "AI & Models" }] },
];
export function navigationGroup(screen: NavScreen) { return NAV_GROUPS.find((group) => group.screens.some((entry) => entry.id === screen))!; }
