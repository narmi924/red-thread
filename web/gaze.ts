// Tie with your eyes: an ordinary webcam, a face model running in this tab, and the turn of your head
// as a pointer along the stage. Webcam gaze is too coarse to pick out one puppet among forty, so the
// pointer only moves left and right and snaps to the nearest person; holding still on someone picks them.
// Nothing leaves the browser: no frames are stored or sent anywhere.
import { FaceLandmarker } from "@mediapipe/tasks-vision";
import loaderUrl from "@mediapipe/tasks-vision/vision_wasm_internal.js?url";
import binaryUrl from "@mediapipe/tasks-vision/vision_wasm_internal.wasm?url";

const MODEL = `${import.meta.env.BASE_URL}models/face_landmarker.task`;

export class HeadPointer {
  video = document.createElement("video");
  x = 0.5;          // 0 = far left of the stage, 1 = far right
  seen = false;     // a face is in view right now
  private lm: FaceLandmarker | null = null;
  private stream: MediaStream | null = null;
  private center: number | null = null;
  private samples: number[] = [];
  private running = false;
  private last = -1;

  async start() {
    this.stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: "user" }, audio: false });
    this.video.srcObject = this.stream;
    this.video.muted = true;
    this.video.playsInline = true;
    await this.video.play();
    this.lm = await FaceLandmarker.createFromOptions(
      { wasmLoaderPath: loaderUrl, wasmBinaryPath: binaryUrl },
      { baseOptions: { modelAssetPath: MODEL, delegate: "GPU" }, runningMode: "VIDEO", numFaces: 1 },
    );
    this.running = true;
    this.center = null;
    this.samples = [];
    this.loop();
  }

  stop() {
    this.running = false;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.lm?.close();
    this.lm = null;
    this.seen = false;
  }

  // Re-centre on wherever the head is pointing now.
  recenter() { this.center = null; this.samples = []; }

  private loop = () => {
    if (!this.running || !this.lm) return;
    const now = performance.now();
    if (this.video.readyState >= 2 && this.video.currentTime !== this.last) {
      this.last = this.video.currentTime;
      const r = this.lm.detectForVideo(this.video, now);
      const f = r.faceLandmarks?.[0];
      this.seen = !!f;
      if (f) {
        // where the nose tip sits between the two cheeks: about 0.5 facing the screen
        const nose = f[1], a = f[234], b = f[454];
        const turn = (nose.x - a.x) / (b.x - a.x || 1e-6);
        if (this.center === null) {
          this.samples.push(turn);
          if (this.samples.length >= 15) this.center = this.samples.sort()[7];
        } else {
          // the camera sees you mirrored: turning to your right moves the nose toward image left
          const target = Math.min(1, Math.max(0, 0.5 - (turn - this.center) * 3.2));
          this.x += (target - this.x) * 0.25;
        }
      }
    }
    requestAnimationFrame(this.loop);
  };
}
