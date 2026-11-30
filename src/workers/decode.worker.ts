import { executeDecodeRequest, type DecodeWorkerRequest } from './decodeDispatch';

self.onmessage = (event: MessageEvent<DecodeWorkerRequest>) => {
  const req = event.data;
  if (!req || req.version !== 1) {
    return;
  }
  const response = executeDecodeRequest(req);
  self.postMessage(response);
};
