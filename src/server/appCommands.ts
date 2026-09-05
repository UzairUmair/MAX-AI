export function parseAppCommand(input: string): "open-command-center" | "close-command-center" | "contacts" | "history" | null {
  const text = input.toLowerCase().trim().replace(/^(?:hey\s+)?max[,\s:]*/, "").replace(/[.!?]+$/, "");
  if (/^(?:open|show) (?:the )?command cent(?:er|re)$|^command cent(?:er|re) (?:kholo|khol do|open karo)$/.test(text)) return "open-command-center";
  if (/^(?:close|hide) (?:the )?command cent(?:er|re)$|^command cent(?:er|re) (?:band karo|band kar do|chupao)$/.test(text)) return "close-command-center";
  if (/^(?:open|show) (?:my )?contact book$|^contact book (?:kholo|khol do|dikhao)$/.test(text)) return "contacts";
  if (/^(?:open|show) (?:my )?chat history$|^chat history (?:kholo|khol do|dikhao)$/.test(text)) return "history";
  return null;
}
