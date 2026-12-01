declare module '*.css';
declare module '@fontsource/*';
declare module '@fontsource/*/*';

interface VeuState {
  fps: number;
  dayT: number;
  timeName: string;
  ascii: number;
  cell: number;
  quality: 'rica' | 'simples';
  rift: number;
  player: { x: number; y: number; z: number };
  yaw: number;
  pitch: number;
  lake: { x: number; z: number };
  boitata: { x: number; y: number; z: number };
  spirit: { x: number; z: number };
  sunYaw: number;
}

interface VeuAPI {
  ready: boolean;
  dismiss: () => void;
  lockTime: (on: boolean) => void;
  setTime: (t: number) => void;
  setAscii: (on: boolean) => void;
  setCell: (size: number) => void;
  setQuality: (high: boolean) => void;
  holdRift: (on: boolean) => void;
  nudgeLook: (dx: number, dy: number) => void;
  setInput: (forward: number, strafe: number) => void;
  setContemplate: (on: boolean) => void;
  heightAt: (x: number, z: number) => number;
  teleport: (x: number, z: number, lookAt?: { x: number; z: number }) => void;
  setCamera: (yaw: number, pitch: number, dist?: number) => void;
  getState: () => VeuState;
}

interface Window {
  __veu?: VeuAPI;
}
