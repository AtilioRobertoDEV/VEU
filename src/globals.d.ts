export {};

declare global {
  interface Window {
    __lumen?: {
      ready: boolean;
      dismiss: () => void;
      setCamera: (yaw: number, pitch: number, dist?: number) => void;
      nudgeLook: (dx: number, dy: number) => void;
      setInput: (forward: number, strafe: number, sprint?: boolean) => void;
      teleport: (x: number, z: number) => void;
      setPhoto: (on: boolean) => void;
      setQuality: (high: boolean) => void;
      getState: () => {
        fps: number;
        yaw: number;
        pitch: number;
        player: { x: number; y: number; z: number };
        photo: boolean;
        high: boolean;
      };
    };
  }
}
