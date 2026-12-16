import { runChargobMatchups } from './chargob-matchups.js';
self.window = self;
self.onmessage = async ({ data }) => {
  try {
    const result = await runChargobMatchups({ opponents: [data.opponent], trials: 1,
      trialOffset: data.trial, resume: data.resume,
      onProgress(p) { self.postMessage({ kind: 'progress', p, row: self.chargobAudit.rows[0] }); } });
    self.postMessage({ kind: 'done', row: result.rows[0] });
  } catch (e) { self.postMessage({ kind: 'error', message: e.message }); }
};
