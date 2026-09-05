import React, { useEffect, useRef, useState } from "react";
import { GeminiService } from "../services/geminiService";

interface OrbitNode {
  id: string;
  label: string;
  value: string;
  angle: number;
  radius: number;
  speed: number;
  color: string;
}

interface NeuralCoreCanvasProps {
  isListening?: boolean;
  isSpeaking?: boolean;
  skillsCount?: number;
  rulesCount?: number;
  projectsCount?: number;
  memoryPct?: number;
  onOrbClick?: () => void;
}

export const NeuralCoreCanvas: React.FC<NeuralCoreCanvasProps> = ({
  isListening = false,
  isSpeaking = false,
  skillsCount = 36,
  rulesCount = 84,
  projectsCount = 12,
  memoryPct = 99,
  onOrbClick,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hoveredNode, setHoveredNode] = useState<string | null>(null);

  const nodesRef = useRef<OrbitNode[]>([
    { id: "skills", label: "Skills", value: String(skillsCount), angle: 0, radius: 140, speed: 0.005, color: "#FFC24B" },
    { id: "projects", label: "Projects", value: String(projectsCount), angle: Math.PI / 3, radius: 145, speed: 0.004, color: "#FFC24B" },
    { id: "rules", label: "Rules", value: String(rulesCount), angle: (2 * Math.PI) / 3, radius: 155, speed: 0.006, color: "#FFC24B" },
    { id: "memory", label: "Memory", value: `${memoryPct}%`, angle: Math.PI, radius: 150, speed: 0.0035, color: "#FFC24B" },
    { id: "resources", label: "Resources", value: "04", angle: (4 * Math.PI) / 3, radius: 140, speed: 0.0055, color: "#FFC24B" },
    { id: "track", label: "On Track", value: "ON", angle: (5 * Math.PI) / 3, radius: 145, speed: 0.0045, color: "#4ADE80" },
  ]);

  useEffect(() => {
    // Update values if props change
    nodesRef.current[0].value = String(skillsCount);
    nodesRef.current[1].value = String(projectsCount);
    nodesRef.current[2].value = String(rulesCount);
    nodesRef.current[3].value = `${memoryPct}%`;
  }, [skillsCount, projectsCount, rulesCount, memoryPct]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animationFrameId: number;
    let time = 0;

    // Generate background particle stars
    const particles = Array.from({ length: 45 }, () => ({
      x: (Math.random() - 0.5) * 400,
      y: (Math.random() - 0.5) * 400,
      size: Math.random() * 1.5 + 0.5,
      alpha: Math.random() * 0.7 + 0.2,
      speed: (Math.random() * 0.2 + 0.05) * (Math.random() > 0.5 ? 1 : -1),
    }));

    const render = () => {
      time += 0.015;
      const width = canvas.width;
      const height = canvas.height;
      const centerX = width / 2;
      const centerY = height / 2;

      ctx.clearRect(0, 0, width, height);

      // Save state
      ctx.save();
      ctx.translate(centerX, centerY);

      // 1. Draw Ambient Glow Gradient
      const ambientGrad = ctx.createRadialGradient(0, 0, 10, 0, 0, 190);
      ambientGrad.addColorStop(0, isListening ? "rgba(239, 68, 68, 0.22)" : isSpeaking ? "rgba(59, 130, 246, 0.22)" : "rgba(255, 194, 75, 0.16)");
      ambientGrad.addColorStop(0.5, "rgba(255, 194, 75, 0.04)");
      ambientGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = ambientGrad;
      ctx.beginPath();
      ctx.arc(0, 0, 190, 0, Math.PI * 2);
      ctx.fill();

      // 2. Draw Background particles
      particles.forEach((p) => {
        p.alpha += p.speed * 0.05;
        if (p.alpha > 0.8 || p.alpha < 0.15) p.speed *= -1;
        ctx.fillStyle = `rgba(255, 194, 75, ${Math.max(0.1, Math.min(0.8, p.alpha))})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      });

      // 3. Draw Concentric Radar Rings
      const ringRadii = [60, 100, 140, 175];
      ringRadii.forEach((r, idx) => {
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.strokeStyle = idx === 2 ? "rgba(255, 194, 75, 0.18)" : "rgba(255, 194, 75, 0.09)";
        ctx.lineWidth = idx === 2 ? 1.2 : 0.8;
        if (idx % 2 === 1) {
          ctx.setLineDash([4, 8]);
        } else {
          ctx.setLineDash([]);
        }
        ctx.stroke();
        ctx.setLineDash([]);
      });

      // 4. Rotating Radar Line Sweep
      ctx.save();
      ctx.rotate(time * 0.4);
      const sweepGrad = ctx.createLinearGradient(0, 0, 160, 0);
      sweepGrad.addColorStop(0, "rgba(255, 194, 75, 0.35)");
      sweepGrad.addColorStop(1, "rgba(255, 194, 75, 0.0)");
      ctx.strokeStyle = sweepGrad;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(165, 0);
      ctx.stroke();
      ctx.restore();

      // 5. Outer HUD Angle Ticks
      ctx.save();
      ctx.rotate(time * -0.1);
      ctx.strokeStyle = "rgba(255, 194, 75, 0.25)";
      ctx.lineWidth = 1;
      for (let i = 0; i < 24; i++) {
        const angle = (i * Math.PI) / 12;
        const r1 = 175;
        const r2 = i % 3 === 0 ? 183 : 179;
        ctx.beginPath();
        ctx.moveTo(Math.cos(angle) * r1, Math.sin(angle) * r1);
        ctx.lineTo(Math.cos(angle) * r2, Math.sin(angle) * r2);
        ctx.stroke();
      }
      ctx.restore();

      // 6. Draw Central Core Orb with Energy Waves
      const pulseMultiplier = isListening ? 1.2 + Math.sin(time * 8) * 0.15 : isSpeaking ? 1.1 + Math.sin(time * 6) * 0.1 : 1 + Math.sin(time * 2) * 0.04;
      const coreRadius = 46 * pulseMultiplier;

      // Energy ray spikes
      const spikeCount = 36;
      ctx.beginPath();
      for (let i = 0; i < spikeCount; i++) {
        const angle = (i * Math.PI * 2) / spikeCount;
        const freqNoise = Math.sin(i * 3 + time * 4) * (isListening || isSpeaking ? 12 : 5);
        const r = coreRadius + 4 + freqNoise;
        const x = Math.cos(angle) * r;
        const y = Math.sin(angle) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fillStyle = isListening ? "rgba(239, 68, 68, 0.25)" : isSpeaking ? "rgba(59, 130, 246, 0.25)" : "rgba(255, 194, 75, 0.2)";
      ctx.fill();
      ctx.strokeStyle = isListening ? "#EF4444" : isSpeaking ? "#60A5FA" : "#FFC24B";
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Central Orb Body
      const orbGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, coreRadius);
      if (isListening) {
        orbGrad.addColorStop(0, "#FEF2F2");
        orbGrad.addColorStop(0.4, "#EF4444");
        orbGrad.addColorStop(1, "#7F1D1D");
      } else if (isSpeaking) {
        orbGrad.addColorStop(0, "#EFF6FF");
        orbGrad.addColorStop(0.4, "#3B82F6");
        orbGrad.addColorStop(1, "#1E3A8A");
      } else {
        orbGrad.addColorStop(0, "#FFFBEB");
        orbGrad.addColorStop(0.35, "#FFC24B");
        orbGrad.addColorStop(0.75, "#D97706");
        orbGrad.addColorStop(1, "#451A03");
      }

      ctx.beginPath();
      ctx.arc(0, 0, coreRadius, 0, Math.PI * 2);
      ctx.fillStyle = orbGrad;
      ctx.fill();

      // Core Hexagon / Sci-Fi Symbol
      ctx.save();
      ctx.rotate(time * 0.3);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.6)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const hexAngle = (i * Math.PI) / 3;
        const hx = Math.cos(hexAngle) * 18;
        const hy = Math.sin(hexAngle) * 18;
        if (i === 0) ctx.moveTo(hx, hy);
        else ctx.lineTo(hx, hy);
      }
      ctx.closePath();
      ctx.stroke();
      ctx.restore();

      // Inner Core Glow Point
      ctx.beginPath();
      ctx.arc(0, 0, 6, 0, Math.PI * 2);
      ctx.fillStyle = "#FFFFFF";
      ctx.shadowColor = "#FFC24B";
      ctx.shadowBlur = 12;
      ctx.fill();
      ctx.shadowBlur = 0;

      // 7. Render Orbiting Satellite Metric Nodes
      nodesRef.current.forEach((node) => {
        node.angle += node.speed;
        const nx = Math.cos(node.angle) * node.radius;
        const ny = Math.sin(node.angle) * node.radius;

        // Connecting filament to center
        ctx.beginPath();
        ctx.moveTo(nx * 0.45, ny * 0.45);
        ctx.lineTo(nx * 0.85, ny * 0.85);
        ctx.strokeStyle = "rgba(255, 194, 75, 0.12)";
        ctx.lineWidth = 0.8;
        ctx.stroke();

        // Node Pin Dot
        ctx.beginPath();
        ctx.arc(nx, ny, 3.5, 0, Math.PI * 2);
        ctx.fillStyle = node.color;
        ctx.fill();

        // Node Glow Ring
        ctx.beginPath();
        ctx.arc(nx, ny, 7 + Math.sin(time * 3 + node.angle) * 1.5, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(255, 194, 75, 0.3)";
        ctx.lineWidth = 1;
        ctx.stroke();

        // Tag label background pill
        const text = `${node.label} ${node.value}`;
        ctx.font = "600 10px 'JetBrains Mono', monospace";
        const textWidth = ctx.measureText(text).width;
        const pillW = textWidth + 12;
        const pillH = 18;
        const pillX = nx - pillW / 2;
        const pillY = ny > 0 ? ny + 10 : ny - 24;

        ctx.fillStyle = "rgba(13, 12, 10, 0.88)";
        ctx.strokeStyle = "rgba(255, 194, 75, 0.35)";
        ctx.lineWidth = 1;

        ctx.beginPath();
        ctx.roundRect(pillX, pillY, pillW, pillH, 4);
        ctx.fill();
        ctx.stroke();

        // Text
        ctx.fillStyle = node.id === "track" ? "#4ADE80" : "#FFC24B";
        ctx.fillText(text, pillX + 6, pillY + 12);
      });

      ctx.restore();

      animationFrameId = requestAnimationFrame(render);
    };

    render();

    return () => {
      cancelAnimationFrame(animationFrameId);
    };
  }, [isListening, isSpeaking]);

  return (
    <div className="relative flex flex-col items-center justify-center select-none">
      <div 
        className="relative cursor-pointer group"
        onClick={() => {
          GeminiService.playTone("beep");
          onOrbClick?.();
        }}
      >
        <canvas
          ref={canvasRef}
          width={420}
          height={420}
          className="w-[360px] h-[360px] md:w-[420px] md:h-[420px] max-w-full drop-shadow-[0_0_25px_rgba(255,194,75,0.15)] transition-transform duration-300 group-hover:scale-[1.02]"
        />

        {/* Tactical interactive indicator under orb */}
        <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 flex items-center gap-2 bg-[#0D0C0A]/90 border border-[#FFC24B]/30 px-3 py-1 rounded-full text-xs font-mono text-[#FFC24B] shadow-[0_0_12px_rgba(255,194,75,0.2)]">
          <span className={`w-2 h-2 rounded-full ${isListening ? "bg-red-500 animate-ping" : isSpeaking ? "bg-blue-400 animate-pulse" : "bg-emerald-400 animate-pulse"}`} />
          <span>{isListening ? "LISTENING..." : isSpeaking ? "SYNTHESIZING..." : "CORE ACTIVE: READY"}</span>
        </div>
      </div>
    </div>
  );
};
