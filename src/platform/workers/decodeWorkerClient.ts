import type { OpticalDecodeResult, PixelImageData, VisionProfileId } from '../../core/profiles/types';
import {
  executeDecodeRequest,
  type DecodeWorkerRequest,
  type DecodeWorkerResponse,
} from '../../workers/decodeDispatch';

export class DecodeWorkerClient {
  private worker: Worker | null = null;
  private nextRequestId = 1;
  private inFlight = false;
  private pending = new Map<number, (result: OpticalDecodeResult) => void>();

  private ensureWorker(): Worker | null {
    if (this.worker) {
      return this.worker;
    }
    if (typeof Worker === 'undefined') {
      return null;
    }
    try {
      const worker = new Worker(new URL('../../workers/decode.worker.ts', import.meta.url), {
        type: 'module',
      });
      worker.onmessage = (event: MessageEvent<DecodeWorkerResponse>) => {
        const res = event.data;
        if (!res || res.version !== 1) {
          return;
        }
        const resolve = this.pending.get(res.requestId);
        if (resolve) {
          this.pending.delete(res.requestId);
          this.inFlight = false;
          resolve(res.result);
        }
      };
      worker.onerror = () => {
        this.inFlight = false;
        for (const [, resolve] of this.pending) {
          resolve({
            status: 'payload-error',
            decodeDurationMs: 0,
            errorMessage: 'Decode worker encountered an unexpected error',
            diagnostics: {},
          });
        }
        this.pending.clear();
      };
      this.worker = worker;
      return worker;
    } catch {
      return null;
    }
  }

  get isBusy(): boolean {
    return this.inFlight;
  }

  async decode(
    image: PixelImageData,
    profileId: VisionProfileId,
    roiRatio: number,
  ): Promise<OpticalDecodeResult> {
    const requestId = this.nextRequestId++;
    // Copy into an independent ArrayBuffer so it can be safely transferred
    const copy = new Uint8ClampedArray(image.data);
    const req: DecodeWorkerRequest = {
      version: 1,
      requestId,
      profileId,
      width: image.width,
      height: image.height,
      roiRatio,
      buffer: copy.buffer,
    };

    const worker = this.ensureWorker();
    if (!worker) {
      return executeDecodeRequest(req).result;
    }

    this.inFlight = true;
    return new Promise<OpticalDecodeResult>((resolve) => {
      this.pending.set(requestId, resolve);
      worker.postMessage(req, [req.buffer]);
    });
  }

  dispose(): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.inFlight = false;
    this.pending.clear();
  }
}
