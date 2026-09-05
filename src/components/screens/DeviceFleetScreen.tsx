import React, { useState } from "react";
import { 
  Smartphone, 
  Laptop, 
  Server, 
  Tablet, 
  Wifi, 
  ShieldAlert, 
  Activity, 
  Plus, 
  RefreshCw, 
  Lock, 
  Unlock, 
  Radio, 
  Check, 
  Battery, 
  MapPin,
  Clock
} from "lucide-react";
import { DeviceNode } from "../../types";
import { GeminiService } from "../../services/geminiService";

interface DeviceFleetScreenProps {
  devices: DeviceNode[];
  onAddDevice: (device: DeviceNode) => void;
  onToggleDeviceStatus: (id: string) => void;
}

export const DeviceFleetScreen: React.FC<DeviceFleetScreenProps> = ({
  devices,
  onAddDevice,
  onToggleDeviceStatus,
}) => {
  const [pingingDeviceId, setPingingDeviceId] = useState<string | null>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [newDeviceName, setNewDeviceName] = useState("");
  const [newDeviceOs, setNewDeviceOs] = useState("Android 14");
  const [newDeviceIp, setNewDeviceIp] = useState("192.168.1.150");
  const [newDeviceLocation, setNewDeviceLocation] = useState("EDGE_STATION_4");
  const [newDeviceRole, setNewDeviceRole] = useState("MOBILE_NODE");

  const getDeviceIcon = (os: string) => {
    if (os.toLowerCase().includes("ios") || os.toLowerCase().includes("android")) {
      return <Smartphone className="w-5 h-5 text-[#FFC24B]" />;
    }
    if (os.toLowerCase().includes("ipad")) {
      return <Tablet className="w-5 h-5 text-[#FFC24B]" />;
    }
    if (os.toLowerCase().includes("iot")) {
      return <Server className="w-5 h-5 text-[#FFC24B]" />;
    }
    return <Laptop className="w-5 h-5 text-[#FFC24B]" />;
  };

  const handlePing = (id: string) => {
    setPingingDeviceId(id);
    GeminiService.playTone("beep");
    setTimeout(() => {
      setPingingDeviceId(null);
      GeminiService.playTone("chime");
    }, 800);
  };

  const handleCreateDevice = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDeviceName.trim()) return;

    GeminiService.playTone("chime");
    onAddDevice({
      id: `dev-${Date.now()}`,
      name: newDeviceName.trim().toUpperCase(),
      os: newDeviceOs,
      ip: newDeviceIp,
      location: newDeviceLocation,
      status: "ONLINE",
      uptime: "1m",
      role: newDeviceRole,
      lastSync: "Just now",
      battery: 100,
    });

    setNewDeviceName("");
    setIsAddModalOpen(false);
  };

  return (
    <div className="space-y-6">
      {/* Top Banner Stats */}
      <div className="hud-panel p-5 rounded-xl flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Smartphone className="w-5 h-5 text-[#FFC24B]" />
            <h2 className="text-lg font-display font-bold text-neutral-100 tracking-wider">
              DEVICE FLEET MANAGEMENT
            </h2>
          </div>
          <p className="text-xs font-mono text-neutral-400 mt-1">
            Persisted device inventory and local simulation controls. No hardware connector is configured.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-4 text-xs font-mono hidden md:flex">
            <div className="text-neutral-400">
              NET HEALTH: <strong className="text-neutral-400">NOT MEASURED</strong>
            </div>
            <div className="text-neutral-400">
              THREATS: <strong className="text-neutral-400">NOT SCANNED</strong>
            </div>
            <div className="text-neutral-400">
              BANDWIDTH: <strong className="text-neutral-400">NOT MEASURED</strong>
            </div>
          </div>

          <button
            onClick={() => {
              GeminiService.playTone("beep");
              setIsAddModalOpen(true);
            }}
            className="hud-btn-primary px-3.5 py-2 rounded text-xs font-mono font-bold flex items-center gap-1.5 shadow-[0_0_15px_rgba(255,194,75,0.3)]"
          >
            <Plus className="w-4 h-4" />
            <span>ADD INVENTORY NODE</span>
          </button>
        </div>
      </div>

      {/* Device Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {devices.map((device) => {
          const isOnline = device.status === "ONLINE";
          const isPinging = pingingDeviceId === device.id;

          return (
            <div
              key={device.id}
              className={`hud-panel p-5 rounded-xl space-y-4 border transition-all ${
                isOnline ? "hover:border-[#FFC24B]/50" : "opacity-60 border-neutral-800"
              }`}
            >
              {/* Card Header */}
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 rounded-lg bg-[#FFC24B]/10 border border-[#FFC24B]/30 flex items-center justify-center">
                    {getDeviceIcon(device.os)}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-display font-bold text-base text-neutral-100">
                        {device.name}
                      </h3>
                      {device.isPrimary && (
                        <span className="text-[9px] font-mono bg-[#FFC24B]/20 text-[#FFC24B] px-1.5 py-0.2 rounded border border-[#FFC24B]/30">
                          PRIMARY
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] font-mono text-neutral-400">{device.os}</div>
                  </div>
                </div>

                <div className="text-right">
                  <div
                    className={`inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded border ${
                      isOnline
                        ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                        : "bg-neutral-800 text-neutral-400 border-neutral-700"
                    }`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${isOnline ? "bg-emerald-400 animate-pulse" : "bg-neutral-500"}`} />
                    {device.status}
                  </div>
                </div>
              </div>

              {/* Specs & Metrics Grid */}
              <div className="grid grid-cols-2 gap-3 text-xs font-mono bg-[#0F0E0B] p-3 rounded-lg border border-[#FFC24B]/10">
                <div className="space-y-1">
                  <div className="text-neutral-400 text-[10px]">IP ADDRESS</div>
                  <div className="text-neutral-200">{device.ip}</div>
                </div>

                <div className="space-y-1">
                  <div className="text-neutral-400 text-[10px]">LOCATION</div>
                  <div className="text-neutral-200 flex items-center gap-1">
                    <MapPin className="w-3 h-3 text-[#FFC24B]" />
                    <span>{device.location}</span>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="text-neutral-400 text-[10px]">UPTIME</div>
                  <div className="text-neutral-200">{device.uptime}</div>
                </div>

                <div className="space-y-1">
                  <div className="text-neutral-400 text-[10px]">ROLE</div>
                  <div className="text-[#FFC24B]">{device.role}</div>
                </div>
              </div>

              {/* Battery & Action Footer */}
              <div className="flex items-center justify-between pt-1">
                {device.battery !== undefined ? (
                  <div className="flex items-center gap-1.5 text-xs font-mono text-neutral-300">
                    <Battery className={`w-4 h-4 ${device.battery < 25 ? "text-red-400" : "text-emerald-400"}`} />
                    <span>{device.battery}% Battery</span>
                  </div>
                ) : (
                  <div className="text-[11px] font-mono text-neutral-400">
                    Automations: {device.automationsCount || 0} active
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handlePing(device.id)}
                    disabled={isPinging || !isOnline}
                    className="hud-btn px-2.5 py-1.5 rounded text-xs font-mono flex items-center gap-1.5 disabled:opacity-40"
                  >
                    <Radio className={`w-3.5 h-3.5 ${isPinging ? "animate-spin text-[#FFC24B]" : ""}`} />
                    <span>{isPinging ? "SIMULATING..." : "SIMULATE PING"}</span>
                  </button>

                  <button
                    onClick={() => {
                      GeminiService.playTone("lock");
                      onToggleDeviceStatus(device.id);
                    }}
                    className="p-1.5 rounded bg-[#1A1713] hover:bg-[#FFC24B]/15 text-neutral-400 hover:text-[#FFC24B] border border-[#FFC24B]/20 transition-colors"
                    title={isOnline ? "Simulate disconnect" : "Simulate reconnect"}
                  >
                    {isOnline ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Add Device Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="hud-panel p-6 rounded-xl w-full max-w-md bg-[#0D0C0A] border border-[#FFC24B]/30 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-[#FFC24B]/15 mb-4">
              <h3 className="font-display font-bold text-base text-neutral-100">
                PROVISION FLEET EDGE NODE
              </h3>
              <button
                onClick={() => setIsAddModalOpen(false)}
                className="text-neutral-400 hover:text-neutral-100 text-xs font-mono"
              >
                [ESC]
              </button>
            </div>

            <form onSubmit={handleCreateDevice} className="space-y-4">
              <div>
                <label className="block text-xs font-mono text-neutral-300 mb-1">NODE IDENTIFIER</label>
                <input
                  type="text"
                  value={newDeviceName}
                  onChange={(e) => setNewDeviceName(e.target.value)}
                  required
                  placeholder="e.g. TACTICAL-GLASSES-01"
                  className="w-full bg-[#14120E] border border-[#FFC24B]/25 focus:border-[#FFC24B] rounded px-3 py-2 text-sm text-neutral-100 font-mono outline-none uppercase"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-mono text-neutral-300 mb-1">OS / FIRMWARE</label>
                  <input
                    type="text"
                    value={newDeviceOs}
                    onChange={(e) => setNewDeviceOs(e.target.value)}
                    className="w-full bg-[#14120E] border border-[#FFC24B]/25 focus:border-[#FFC24B] rounded px-3 py-2 text-xs text-neutral-100 font-mono outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-mono text-neutral-300 mb-1">IP ADDRESS</label>
                  <input
                    type="text"
                    value={newDeviceIp}
                    onChange={(e) => setNewDeviceIp(e.target.value)}
                    className="w-full bg-[#14120E] border border-[#FFC24B]/25 focus:border-[#FFC24B] rounded px-3 py-2 text-xs text-neutral-100 font-mono outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-mono text-neutral-300 mb-1">LOCATION TAG</label>
                  <input
                    type="text"
                    value={newDeviceLocation}
                    onChange={(e) => setNewDeviceLocation(e.target.value)}
                    className="w-full bg-[#14120E] border border-[#FFC24B]/25 focus:border-[#FFC24B] rounded px-3 py-2 text-xs text-neutral-100 font-mono outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-mono text-neutral-300 mb-1">ROLE</label>
                  <input
                    type="text"
                    value={newDeviceRole}
                    onChange={(e) => setNewDeviceRole(e.target.value)}
                    className="w-full bg-[#14120E] border border-[#FFC24B]/25 focus:border-[#FFC24B] rounded px-3 py-2 text-xs text-neutral-100 font-mono outline-none uppercase"
                  />
                </div>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="hud-btn px-4 py-2 rounded text-xs font-mono"
                >
                  CANCEL
                </button>
                <button
                  type="submit"
                  className="hud-btn-primary px-4 py-2 rounded text-xs font-mono font-bold"
                >
                  ENROLL NODE
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
