/**
 * The verification contract (CLAUDE.md, 2026-08-03): a change tool's own summary
 * is not evidence the edit landed. apply_timeline_removals and insert_clip must
 * re-read the timeline, attach `verify`, and drop `success` to false when that
 * re-read finds a gap or a video/audio mismatch.
 *
 * The re-read is real here: list_sequence_tracks' ExtendScript is executed
 * against a small fake Premiere DOM, so these tests cover the script that
 * computes `verify` as well as the TypeScript that judges it. Only the
 * mutation scripts themselves (razor / insertClip, which need QE) are stubbed,
 * and they are stubbed to claim full success, which is the failure mode the
 * contract exists for.
 */

import { PremiereProTools } from '../../tools/index.js';
import { PremiereProBridge } from '../../bridge/index.js';

jest.mock('../../bridge/index.js');
// whisperRunner uses import.meta, which ts-jest's CJS output cannot parse. These
// tests never transcribe, so keep the real module out of the import graph.
jest.mock('../../utils/whisperRunner.js', () => ({ transcribeAudio: jest.fn() }));

const TICKS_PER_SECOND = 254016000000;

type Span = [number, number];

function fakeTrack(name: string, spans: Span[]) {
  const clips: any = { numItems: spans.length };
  let srcCursor = 0;
  spans.forEach(([start, end], i) => {
    const duration = end - start;
    clips[i] = {
      nodeId: `${name}-${i}`,
      name: `${name} clip ${i}`,
      start: { seconds: start },
      end: { seconds: end },
      duration: { seconds: duration },
      inPoint: { seconds: srcCursor },
      outPoint: { seconds: srcCursor + duration },
    };
    srcCursor += duration;
  });
  return { name, clips };
}

function fakeSequence(video: Span[][], audio: Span[][]) {
  const videoTracks: any = { numTracks: video.length };
  video.forEach((spans, i) => { videoTracks[i] = fakeTrack(`V${i + 1}`, spans); });
  const audioTracks: any = { numTracks: audio.length };
  audio.forEach((spans, i) => { audioTracks[i] = fakeTrack(`A${i + 1}`, spans); });
  const lastEnd = Math.max(0, ...[...video, ...audio].flat().map(([, end]) => end));
  return {
    sequenceID: 'seq-1',
    name: 'Edit',
    end: String(Math.round(lastEnd * TICKS_PER_SECOND)),
    videoTracks,
    audioTracks,
  };
}

/** Run a generated ExtendScript body against the fake DOM, the way the CEP panel would. */
function runExtendScript(script: string, sequence: any): string {
  const fn = new Function('app', '__findSequence', '__ticksToSeconds', script);
  return fn(
    { project: { activeSequence: sequence } },
    () => sequence,
    (ticks: string) => Number(ticks) / TICKS_PER_SECOND,
  );
}

const isTrackReadScript = (script: string) => script.includes('var WITH_SRC');

describe('edit self-checks (verify contract)', () => {
  let tools: PremiereProTools;
  let mockBridge: jest.Mocked<PremiereProBridge>;

  /**
   * Route bridge calls: the timeline re-read runs for real against `timeline`;
   * any other script (the mutation) answers with `mutationResult`.
   */
  function wireBridge(timeline: any, mutationResult: Record<string, unknown>) {
    const mutationScripts: string[] = [];
    mockBridge.executeScript.mockImplementation(async (script: string) => {
      if (isTrackReadScript(script)) return runExtendScript(script, timeline) as any;
      mutationScripts.push(script);
      return JSON.stringify(mutationResult) as any;
    });
    return mutationScripts;
  }

  const parse = (raw: any) => (typeof raw === 'string' ? JSON.parse(raw) : raw);

  beforeEach(() => {
    jest.clearAllMocks();
    mockBridge = new PremiereProBridge() as jest.Mocked<PremiereProBridge>;
    mockBridge.executeScript = jest.fn();
    tools = new PremiereProTools(mockBridge);
  });

  describe('list_sequence_tracks.verify', () => {
    async function verifyOf(timeline: any) {
      mockBridge.executeScript.mockImplementation(async (script: string) => runExtendScript(script, timeline) as any);
      const result = parse(await tools.executeTool('list_sequence_tracks', { sequenceId: 'seq-1' }));
      expect(result.success).toBe(true);
      return result.verify;
    }

    it('reports a clean, contiguous, in-parity timeline', async () => {
      const verify = await verifyOf(fakeSequence([[[0, 5], [5, 12]]], [[[0, 5], [5, 12]]]));

      expect(verify.gapCount).toBe(0);
      expect(verify.contiguous).toBe(true);
      expect(verify.avParity).toBe(true);
      expect(verify.measuredEndSec).toBeCloseTo(12);
      expect(verify.durationMatchesClips).toBe(true);
    });

    it('counts a hole left on both tracks as gaps', async () => {
      const verify = await verifyOf(fakeSequence([[[0, 5], [32, 40]]], [[[0, 5], [32, 40]]]));

      expect(verify.gapCount).toBe(2);
      expect(verify.contiguous).toBe(false);
      // Parity alone would not catch this: both tracks carry the same hole.
      expect(verify.avParity).toBe(true);
    });

    it('flags a clip-count mismatch between V1 and A1', async () => {
      const verify = await verifyOf(fakeSequence([[[0, 5], [5, 12]]], [[[0, 12]]]));

      expect(verify.avParity).toBe(false);
      expect(verify.note).toMatch(/V1 has 2 clips, A1 has 1/);
    });

    it('flags V1 and A1 ending at different times', async () => {
      const verify = await verifyOf(fakeSequence([[[0, 5], [5, 12]]], [[[0, 5], [5, 10]]]));

      expect(verify.avParity).toBe(false);
      expect(verify.note).toMatch(/V1 ends at 12s, A1 at 10s/);
      expect(verify.measuredEndSec).toBeCloseTo(12);
    });

    it('measures the end from the clips, not from sequence.end', async () => {
      const timeline = fakeSequence([[[0, 8]]], [[[0, 8]]]);
      timeline.end = String(20 * TICKS_PER_SECOND); // stale transient duration
      const verify = await verifyOf(timeline);

      expect(verify.measuredEndSec).toBeCloseTo(8);
      expect(verify.reportedDurationSec).toBeCloseTo(20);
      expect(verify.durationMatchesClips).toBe(false);
    });
  });

  describe('apply_timeline_removals', () => {
    // What the ripple script reports when it believes everything went fine.
    const claimsFullSuccess = {
      success: true,
      dryRun: false,
      sequenceId: 'seq-1',
      plannedSec: 27,
      fullyApplied: true,
      shortfallSec: 0,
      inSync: true,
      removedSecPerTrack: { video0: 27, audio0: 27 },
    };
    const args = { sequenceId: 'seq-1', removals: [{ start: 5, end: 32 }], backup: false };

    it('keeps success when the re-read timeline is clean', async () => {
      wireBridge(fakeSequence([[[0, 5], [5, 13]]], [[[0, 5], [5, 13]]]), claimsFullSuccess);

      const result = parse(await tools.executeTool('apply_timeline_removals', args));

      expect(result.success).toBe(true);
      expect(result.verified).toBe(true);
      expect(result.verifyProblems).toBeNull();
      expect(result.verify.contiguous).toBe(true);
    });

    it('turns success to false when a gap is left behind despite fullyApplied:true', async () => {
      // The real incident: every self-reported flag was fine, and a 27s hole remained.
      wireBridge(fakeSequence([[[0, 5], [32, 40]]], [[[0, 5], [32, 40]]]), claimsFullSuccess);

      const result = parse(await tools.executeTool('apply_timeline_removals', args));

      expect(result.fullyApplied).toBe(true);
      expect(result.inSync).toBe(true);
      expect(result.success).toBe(false);
      expect(result.verified).toBe(false);
      expect(result.verify.gapCount).toBe(2);
      expect(result.verifyProblems).toEqual([expect.stringMatching(/2 gap\(s\) in the timeline/)]);
    });

    it('turns success to false when video and audio fall out of parity', async () => {
      wireBridge(fakeSequence([[[0, 5], [5, 13]]], [[[0, 5], [5, 10]]]), claimsFullSuccess);

      const result = parse(await tools.executeTool('apply_timeline_removals', args));

      expect(result.inSync).toBe(true);
      expect(result.success).toBe(false);
      expect(result.verify.avParity).toBe(false);
      expect(result.verifyProblems).toEqual([expect.stringMatching(/V1 ends at 13s, A1 at 10s/)]);
    });

    it('reports both problems when there is a gap and a mismatch', async () => {
      wireBridge(fakeSequence([[[0, 5], [32, 40]]], [[[0, 5], [32, 38]]]), claimsFullSuccess);

      const result = parse(await tools.executeTool('apply_timeline_removals', args));

      expect(result.success).toBe(false);
      expect(result.verifyProblems).toHaveLength(2);
    });

    it('passes a failed mutation through without re-reading the timeline', async () => {
      const mutationScripts = wireBridge(fakeSequence([[[0, 5]]], [[[0, 5]]]), {
        success: false,
        error: 'every span was rejected by the A/V sync check',
      });

      const result = parse(await tools.executeTool('apply_timeline_removals', args));

      expect(result.success).toBe(false);
      expect(result.verify).toBeUndefined();
      expect(mutationScripts).toHaveLength(1);
      expect(mockBridge.executeScript).toHaveBeenCalledTimes(1);
    });
  });

  describe('insert_clip', () => {
    const args = { projectItemId: 'item-1', sourceIn: 10, sourceOut: 14, timelineAt: 5, sequenceId: 'seq-1' };
    const claimsInserted = (grewBy = 4) => ({
      success: true,
      mode: 'insert',
      sequenceId: 'seq-1',
      spanSec: 4,
      tracksPlaced: ['video0', 'audio0 (linked)'],
      videoEndBefore: 12,
      videoEndAfter: 12 + grewBy,
      videoGrewBySec: grewBy,
    });

    it('keeps success when the insert lands cleanly', async () => {
      wireBridge(fakeSequence([[[0, 5], [5, 9], [9, 16]]], [[[0, 5], [5, 9], [9, 16]]]), claimsInserted());

      const result = parse(await tools.executeTool('insert_clip', args));

      expect(result.success).toBe(true);
      expect(result.verified).toBe(true);
      expect(result.verify.measuredEndSec).toBeCloseTo(16);
    });

    it('turns success to false when the insert leaves a gap', async () => {
      wireBridge(fakeSequence([[[0, 5], [5, 9], [10, 17]]], [[[0, 5], [5, 9], [10, 17]]]), claimsInserted());

      const result = parse(await tools.executeTool('insert_clip', args));

      expect(result.success).toBe(false);
      expect(result.verify.gapCount).toBe(2);
      expect(result.verifyProblems).toEqual([expect.stringMatching(/gap\(s\) in the timeline/)]);
    });

    it('turns success to false when the video went in but the audio did not', async () => {
      wireBridge(fakeSequence([[[0, 5], [5, 9], [9, 16]]], [[[0, 5], [5, 12]]]), claimsInserted());

      const result = parse(await tools.executeTool('insert_clip', args));

      expect(result.success).toBe(false);
      expect(result.verify.avParity).toBe(false);
      expect(result.verifyProblems).toEqual([expect.stringMatching(/V1 has 3 clips, A1 has 2/)]);
    });

    it('turns success to false when the timeline grew by the wrong amount', async () => {
      wireBridge(fakeSequence([[[0, 5], [5, 7], [7, 14]]], [[[0, 5], [5, 7], [7, 14]]]), claimsInserted(2));

      const result = parse(await tools.executeTool('insert_clip', args));

      expect(result.success).toBe(false);
      expect(result.verify.contiguous).toBe(true);
      expect(result.verifyProblems).toEqual(['expected +4.000s, timeline grew 2.000s']);
    });
  });
});
