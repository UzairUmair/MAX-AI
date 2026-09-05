import { useCallback, useEffect, useRef, useState } from "react";
import { speakAsMax, isMaxSpeechBusy } from "./maxSpeech";
import type { ModelEngineConfig } from "../types";
import type { MessageAlert } from "../server/messaging/messageAlerts";
import { isExternalCallBlocked, canSpeakIncomingCallAlert } from "./whatsappCallState";

export function useMessageAlerts(voiceOpen: boolean, config: ModelEngineConfig) {
  const [notice, setNotice] = useState<MessageAlert | null>(null);
  const [error, setError] = useState("");
  const spoken = useRef<MessageAlert[]>([]);
  const busy = useRef(false);
  const current = useRef({ voiceOpen, config }); current.current = { voiceOpen, config };
  const dismiss = useCallback(() => setNotice(null), []);
  const acknowledge = async (id: string, stage: "ui" | "tts-queued" | "tts-played") => {
    try { await fetch("/api/message-alerts/ack", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, stage }), signal: AbortSignal.timeout(4000) }); } catch { /* diagnostic acknowledgement must never block an alert */ }
  };
  const drain = async (betweenTurns = false) => {
    if (busy.current || isMaxSpeechBusy()) return;
    const incomingCall = spoken.current[0]?.kind === "call" && canSpeakIncomingCallAlert();
    if (isExternalCallBlocked() && !incomingCall) return;
    if (current.current.voiceOpen && !betweenTurns && !incomingCall) return;
    while(spoken.current[0] && Date.now()-spoken.current[0].at>120000)spoken.current.shift();
    const alert=spoken.current.shift();if(!alert)return;
    busy.current=true;
    try { const result=await speakAsMax(alert.speech,{config:current.current.config,priority:"background"});if(result.ok)void acknowledge(alert.id,"tts-played"); }
    finally {busy.current=false;}
  };
  useEffect(()=>{
    let stopped=false, polling=false;
    const poll=async()=>{
      if(polling)return;polling=true;
      try {
        const response=await fetch("/api/message-alerts",{signal:AbortSignal.timeout(4000)});
        if(!response.ok)throw new Error();const data=await response.json();if(stopped)return;
        setError("");
        if(!data.enabled||data.dnd){spoken.current=[];setNotice(null);return;}
        for(const alert of data.alerts as MessageAlert[]){
          if(stopped||alert.claimed||Date.now()-alert.at>120000)continue;
          // Visual alerts never wait for the microphone. Server claims prevent
          // multiple MAX tabs from announcing the same alert twice.
          const claim=await fetch("/api/message-alerts/claim",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:alert.id}),signal:AbortSignal.timeout(4000)});
          if(!claim.ok)throw new Error();const {alert:claimed}=await claim.json();if(stopped)return;if(!claimed)continue;
          setNotice(claimed);
          void acknowledge(claimed.id,"ui");
          if("Notification" in window && Notification.permission==="granted"){
            try {new Notification(claimed.kind==="call"?"Incoming WhatsApp call":"MAX · WhatsApp message",{body:claimed.sender+": "+claimed.text,tag:claimed.id});}catch{/* in-app notice remains available */}
          }
          if(claimed.voice){spoken.current.push(claimed);void acknowledge(claimed.id,"tts-queued");}
        }
        void drain();
      }catch{if(!stopped)setError("WhatsApp alerts are temporarily unavailable. Check the MAX connection.");}
      finally{polling=false;}
    };
    void poll();const timer=window.setInterval(()=>void poll(),1500);
    return()=>{stopped=true;clearInterval(timer);};
  },[]);
  return {notice,error,dismiss,drainBetweenTurns:()=>drain(true)};
}
