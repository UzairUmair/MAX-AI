import React, { useState } from "react";
import { User, Mail, Shield, X, Check, ArrowRight, UserCheck, ShieldAlert, Cpu } from "lucide-react";
import { OperatorProfile } from "../types";
import { GeminiService } from "../services/geminiService";

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentOperator: OperatorProfile;
  onLoginSuccess: (operator: OperatorProfile) => void;
}

const PRESET_OPERATORS: OperatorProfile[] = [
  {
    id: "op-commander",
    callsign: "VANCE-MAX",
    name: "Commander Vance",
    email: "max.command@sys.net",
    role: "MISSION COMMANDER",
    clearance: "L5 CLEARANCE",
    rootAccess: true,
    avatar: "VM",
  },
  {
    id: "op-architect",
    callsign: "ARCH-NEO",
    name: "Dr. Elena Ramos",
    email: "e.ramos@neural.grid",
    role: "SYSTEM ARCHITECT",
    clearance: "L4 CLEARANCE",
    rootAccess: true,
    avatar: "ER",
  },
  {
    id: "op-field",
    callsign: "SCOUT-ZERO",
    name: "Field Operative 07",
    email: "scout07@tactical.net",
    role: "FIELD SCOUT",
    clearance: "L3 CLEARANCE",
    rootAccess: false,
    avatar: "S7",
  },
];

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  currentOperator,
  onLoginSuccess,
}) => {
  const [callsign, setCallsign] = useState(currentOperator.callsign);
  const [name, setName] = useState(currentOperator.name);
  const [email, setEmail] = useState(currentOperator.email);
  const [role, setRole] = useState(currentOperator.role);
  const [clearance, setClearance] = useState(currentOperator.clearance || "L5 CLEARANCE");
  const [rootAccess, setRootAccess] = useState(currentOperator.rootAccess);

  if (!isOpen) return null;

  const handleSelectPreset = (op: OperatorProfile) => {
    setCallsign(op.callsign);
    setName(op.name);
    setEmail(op.email);
    setRole(op.role);
    setClearance(op.clearance);
    setRootAccess(op.rootAccess);
    GeminiService.playTone("beep");
  };

  const handleApply = (e: React.FormEvent) => {
    e.preventDefault();
    GeminiService.playTone("lock");

    const initials = name
      .split(" ")
      .map((n) => n[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "OP";

    const newProfile: OperatorProfile = {
      id: currentOperator.id || `op-${Date.now()}`,
      callsign: callsign.toUpperCase().trim(),
      name: name.trim() || callsign,
      email: email.trim(),
      role: role.trim() || "OPERATOR",
      clearance,
      rootAccess,
      avatar: initials,
    };

    onLoginSuccess(newProfile);
    GeminiService.playTone("chime");
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
      <div className="hud-panel relative w-full max-w-3xl rounded-xl border border-[#FFC24B]/30 shadow-[0_0_60px_rgba(255,194,75,0.18)] bg-[#0C0B09] overflow-hidden grid grid-cols-1 md:grid-cols-5">
        {/* Close Button */}
        <button
          onClick={() => {
            GeminiService.playTone("beep");
            onClose();
          }}
          className="absolute top-4 right-4 z-20 p-1.5 rounded bg-[#1A1713] text-neutral-400 hover:text-[#FFC24B] border border-[#FFC24B]/20"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Left Column: Preset Roster */}
        <div className="md:col-span-2 p-6 bg-gradient-to-br from-[#12100C] via-[#0D0C09] to-[#070707] border-b md:border-b-0 md:border-r border-[#FFC24B]/20 flex flex-col justify-between">
          <div className="space-y-4">
            <div>
              <div className="flex items-center gap-2">
                <div className="w-2.5 h-2.5 rounded-full bg-[#FFC24B] animate-ping" />
                <span className="text-[10px] font-mono font-bold tracking-widest text-[#FFC24B] uppercase">
                  OPERATOR PROFILES
                </span>
              </div>
              <h2 className="text-lg font-display font-bold text-neutral-100 mt-1">
                Profile Switcher
              </h2>
              <p className="text-xs text-neutral-400 mt-1">
                Single-operator local system. Switch roles or customize your handle below.
              </p>
            </div>

            {/* Presets List */}
            <div className="space-y-2 pt-2">
              <span className="text-[10px] font-mono text-neutral-500 uppercase tracking-wider">
                QUICK SELECT ROSTER:
              </span>
              {PRESET_OPERATORS.map((op) => {
                const isSelected = callsign.toUpperCase() === op.callsign;
                return (
                  <button
                    key={op.id}
                    type="button"
                    onClick={() => handleSelectPreset(op)}
                    className={`w-full text-left p-3 rounded-lg border transition-all flex items-center justify-between ${
                      isSelected
                        ? "bg-[#FFC24B]/15 border-[#FFC24B] text-neutral-100 shadow-[0_0_15px_rgba(255,194,75,0.15)]"
                        : "bg-[#14120E] border-neutral-800 text-neutral-300 hover:border-[#FFC24B]/40 hover:bg-[#1A1712]"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-md bg-[#FFC24B]/20 border border-[#FFC24B]/40 flex items-center justify-center font-mono font-bold text-xs text-[#FFC24B]">
                        {op.avatar}
                      </div>
                      <div>
                        <div className="text-xs font-mono font-bold text-neutral-200">
                          {op.callsign}
                        </div>
                        <div className="text-[10px] text-neutral-400">{op.role}</div>
                      </div>
                    </div>
                    {isSelected && <Check className="w-4 h-4 text-[#FFC24B]" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-4 border-t border-[#FFC24B]/15 text-[10px] font-mono text-neutral-400 space-y-1">
            <div className="flex justify-between">
              <span>STORAGE MODE:</span>
              <span className="text-emerald-400">LOCAL WRITE-LOCK</span>
            </div>
            <div className="flex justify-between">
              <span>ACTIVE PROFILE:</span>
              <span className="text-[#FFC24B]">{currentOperator.callsign}</span>
            </div>
          </div>
        </div>

        {/* Right Column: Custom Edit Form */}
        <div className="md:col-span-3 p-6 flex flex-col justify-between bg-[#0B0A08]/90">
          <div>
            <span className="text-[10px] font-mono text-[#FFC24B] tracking-wider uppercase">
              CUSTOMIZE OPERATOR ATTRIBUTES
            </span>
            <h3 className="text-base font-display font-bold text-neutral-100 mt-1">
              Active Call Sign & Identity
            </h3>

            <form onSubmit={handleApply} className="space-y-3.5 mt-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-mono text-neutral-400 mb-1">
                    CALL SIGN / HANDLE
                  </label>
                  <input
                    type="text"
                    value={callsign}
                    onChange={(e) => setCallsign(e.target.value)}
                    required
                    placeholder="e.g. VANCE-MAX"
                    className="w-full bg-[#14120E] border border-[#FFC24B]/25 focus:border-[#FFC24B] rounded px-3 py-2 text-xs text-neutral-100 font-mono outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-mono text-neutral-400 mb-1">
                    DISPLAY NAME
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    placeholder="e.g. Commander Vance"
                    className="w-full bg-[#14120E] border border-[#FFC24B]/25 focus:border-[#FFC24B] rounded px-3 py-2 text-xs text-neutral-100 font-mono outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-mono text-neutral-400 mb-1">
                  OPERATOR EMAIL / COMMS ID
                </label>
                <div className="relative">
                  <Mail className="absolute left-3 top-2.5 w-3.5 h-3.5 text-neutral-500" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    placeholder="commander@sys.net"
                    className="w-full bg-[#14120E] border border-[#FFC24B]/25 focus:border-[#FFC24B] rounded pl-8 pr-3 py-2 text-xs text-neutral-100 font-mono outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-mono text-neutral-400 mb-1">
                    MISSION ROLE
                  </label>
                  <input
                    type="text"
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                    required
                    placeholder="e.g. MISSION COMMANDER"
                    className="w-full bg-[#14120E] border border-[#FFC24B]/25 focus:border-[#FFC24B] rounded px-3 py-2 text-xs text-neutral-100 font-mono outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-mono text-neutral-400 mb-1">
                    CLEARANCE TIER
                  </label>
                  <select
                    value={clearance}
                    onChange={(e) => setClearance(e.target.value)}
                    className="w-full bg-[#14120E] border border-[#FFC24B]/25 focus:border-[#FFC24B] rounded px-3 py-2 text-xs text-neutral-100 font-mono outline-none"
                  >
                    <option value="L5 CLEARANCE">L5 CLEARANCE (MAX OMNI)</option>
                    <option value="L4 CLEARANCE">L4 CLEARANCE (SYS ARCHITECT)</option>
                    <option value="L3 CLEARANCE">L3 CLEARANCE (FIELD AGENT)</option>
                    <option value="L2 CLEARANCE">L2 CLEARANCE (GUEST)</option>
                  </select>
                </div>
              </div>

              <div className="pt-2">
                <label className="flex items-center gap-2 text-xs font-mono text-neutral-300 cursor-pointer bg-[#14120E] p-2.5 rounded border border-neutral-800">
                  <input
                    type="checkbox"
                    checked={rootAccess}
                    onChange={(e) => setRootAccess(e.target.checked)}
                    className="rounded border-[#FFC24B]/30 bg-[#0B0A08] text-[#FFC24B] focus:ring-0"
                  />
                  <div className="flex items-center gap-1.5">
                    <Shield className="w-3.5 h-3.5 text-[#FFC24B]" />
                    <span>Mark this local profile as a root operator (display preference only)</span>
                  </div>
                </label>
              </div>

              <button
                type="submit"
                className="hud-btn-primary w-full py-2.5 rounded flex items-center justify-center gap-2 text-xs font-mono font-bold tracking-wider uppercase mt-4 shadow-[0_0_20px_rgba(255,194,75,0.25)]"
              >
                <UserCheck className="w-4 h-4" />
                <span>ACTIVATE OPERATOR PROFILE</span>
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
