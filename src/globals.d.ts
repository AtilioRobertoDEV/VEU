interface VeuState {
  fps: number;
  yaw: number;
  pitch: number;
  player: { x: number; y: number; z: number };
  night: number;
  golden: number;
  sit: number;
}

interface VeuAPI {
  ready: boolean;
  dismiss: () => void;
  lockTime: (on: boolean) => void;
  setTime: (t: number) => void;
  setAscii: (on: boolean) => void;
  setQuality: (high: boolean) => void;
  teleport: (x: number, z: number) => void;
  setCamera: (yaw: number, pitch: number, dist?: number) => void;
  nudgeLook: (dx: number, dy: number) => void;
  setInput: (forward: number, strafe: number) => void;
  setContemplate: (on: boolean) => void;
  holdRift: (on: boolean) => void;
  getState: () => VeuState;
}

interface Window {
  __veu?: VeuAPI;
}
