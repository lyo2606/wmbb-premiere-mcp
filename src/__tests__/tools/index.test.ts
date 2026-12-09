/**
 * Unit tests for PremiereProTools
 */

import { PremiereProTools } from '../../tools/index.js';
import { PremiereProBridge } from '../../bridge/index.js';

jest.mock('../../bridge/index.js');

describe('PremiereProTools', () => {
  let tools: PremiereProTools;
  let mockBridge: jest.Mocked<PremiereProBridge>;

  beforeEach(() => {
    mockBridge = new PremiereProBridge() as jest.Mocked<PremiereProBridge>;
    tools = new PremiereProTools(mockBridge);
    jest.clearAllMocks();
  });

  describe('getAvailableTools()', () => {
    it('returns the cut-edit + captions tool catalog', () => {
      const toolNames = tools.getAvailableTools().map((tool) => tool.name);

      expect(toolNames).toHaveLength(26);
      expect(new Set(toolNames).size).toBe(toolNames.length);
      // The two core pipelines and what verifies them.
      for (const name of [
        'list_sequence_tracks',
        'insert_clip',
        'analyze_speech_edit_points',
        'analyze_sequence_cuts',
        'apply_sequence_cuts',
        'apply_timeline_removals',
        'export_captions',
        'read_sequence_captions',
        'backup_sequence',
        'restore_sequence_backup',
      ]) {
        expect(toolNames).toContain(name);
      }
    });

    it('does not ship tools that were pruned from the catalog', () => {
      const toolNames = tools.getAvailableTools().map((tool) => tool.name);

      for (const name of [
        'create_project',
        'open_project',
        'create_sequence',
        'import_media',
        'add_to_timeline',
        'split_clip',
        'add_transition',
        'setup_ducking',
        'add_to_render_queue',
        'build_motion_graphics_demo',
        'assemble_product_spot',
        'build_brand_spot_from_mogrt_and_assets',
        // Amplitude-based silence detection is banned (see CLAUDE.md).
        'analyze_audio_edit_points',
      ]) {
        expect(toolNames).not.toContain(name);
      }
    });

    it('returns valid tool metadata', () => {
      for (const tool of tools.getAvailableTools()) {
        expect(typeof tool.name).toBe('string');
        expect(typeof tool.description).toBe('string');
        expect(tool.inputSchema).toBeDefined();
      }
    });
  });

  describe('executeTool()', () => {
    it('returns a clear error for unknown tools', async () => {
      const result = await tools.executeTool('unknown_tool', {});

      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');
    });

    it('validates tool arguments with zod', async () => {
      const result = await tools.executeTool('set_active_sequence', {});

      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid arguments');
      expect(mockBridge.executeScript).not.toHaveBeenCalled();
    });

    it('converts bridge exceptions into tool errors', async () => {
      mockBridge.executeScript.mockRejectedValue(new Error('Bridge error'));

      const result = await tools.executeTool('list_project_items', {});

      expect(result.success).toBe(false);
      expect(result.error).toContain('Tool execution failed');
    });
  });

  describe('script-backed tools', () => {
    it('executes list_project_items', async () => {
      mockBridge.executeScript.mockResolvedValue({
        success: true,
        items: [],
        bins: [],
        totalItems: 0,
        totalBins: 0
      });

      const result = await tools.executeTool('list_project_items', {});

      expect(mockBridge.executeScript).toHaveBeenCalled();
      expect(result.success).toBe(true);
    });

    it('supports razoring a timeline across multiple tracks', async () => {
      mockBridge.executeScript.mockResolvedValue({
        success: true,
        sequenceId: 'seq-123',
        time: 12.5,
        timecode: '00:00:12:15',
        cutVideoTracks: [0, 1],
        cutAudioTracks: [0, 2, 3]
      });

      const result = await tools.executeTool('razor_timeline_at_time', {
        sequenceId: 'seq-123',
        time: 12.5,
        videoTrackIndices: [0, 1],
        audioTrackIndices: [0, 2, 3]
      });

      expect(mockBridge.executeScript).toHaveBeenCalled();
      expect(result.success).toBe(true);
      expect(result.cutVideoTracks).toEqual([0, 1]);
      expect(result.cutAudioTracks).toEqual([0, 2, 3]);
    });

    it('looks up clip properties in the requested sequence', async () => {
      mockBridge.executeScript.mockResolvedValue({ success: true, properties: {} });

      const result = await tools.executeTool('get_clip_properties', {
        clipId: 'clip-123',
        sequenceId: 'seq-456'
      });

      expect(result.success).toBe(true);
      expect(mockBridge.executeScript).toHaveBeenCalledWith(expect.stringContaining('__findClip("clip-123", "seq-456")'));
    });

    it('removes clips from the requested sequence', async () => {
      mockBridge.executeScript.mockResolvedValue({ success: true, clipId: 'clip-123' });

      const result = await tools.executeTool('remove_from_timeline', {
        clipId: 'clip-123',
        sequenceId: 'seq-456',
        deleteMode: 'lift'
      });

      expect(result.success).toBe(true);
      expect(mockBridge.executeScript).toHaveBeenCalledWith(expect.stringContaining('__findClip("clip-123", "seq-456")'));
      expect(mockBridge.executeScript).toHaveBeenCalledWith(expect.stringContaining('var isRipple = "lift" === "ripple";'));
    });
  });

  describe('insert_clip self-verification', () => {
    // Mutating tools re-read the timeline and attach `verify`. A mutation that
    // reports success must not stay success:true if the timeline disagrees.
    const parse = (r: any) => (typeof r === 'string' ? JSON.parse(r) : r);

    const insertResult = (grewBy: number) => ({
      success: true,
      mode: 'insert',
      sequenceId: 'seq-1',
      sourceIn: 10,
      sourceOut: 14,
      spanSec: 4,
      timelineAt: 0,
      videoGrewBySec: grewBy,
    });

    const tracksResult = (verify: Record<string, unknown>) => ({
      success: true,
      sequenceId: 'seq-1',
      verify: {
        measuredEndSec: 64,
        gapCount: 0,
        contiguous: true,
        avParity: true,
        note: null,
        ...verify,
      },
      videoTracks: [],
      audioTracks: [],
    });

    const args = { projectItemId: 'item-1', sourceIn: 10, sourceOut: 14, timelineAt: 0, sequenceId: 'seq-1' };

    it('rejects a span whose out point is not after its in point, without calling the bridge', async () => {
      const result = parse(await tools.executeTool('insert_clip', { ...args, sourceOut: 10 }));

      expect(result.success).toBe(false);
      expect(result.error).toMatch(/sourceOut must be greater/);
      expect(mockBridge.executeScript).not.toHaveBeenCalled();
    });

    it('stays successful and attaches verify when the timeline grew by the span', async () => {
      mockBridge.executeScript
        .mockResolvedValueOnce(insertResult(4))
        .mockResolvedValueOnce(tracksResult({}));

      const result = parse(await tools.executeTool('insert_clip', args));

      expect(mockBridge.executeScript).toHaveBeenCalledTimes(2);
      expect(result.success).toBe(true);
      expect(result.verified).toBe(true);
      expect(result.verify.measuredEndSec).toBe(64);
      expect(result.verifyProblems).toBeNull();
    });

    it('downgrades to success:false when the re-read timeline has a gap', async () => {
      mockBridge.executeScript
        .mockResolvedValueOnce(insertResult(4))
        .mockResolvedValueOnce(tracksResult({ gapCount: 1, contiguous: false }));

      const result = parse(await tools.executeTool('insert_clip', args));

      expect(result.success).toBe(false);
      expect(result.verified).toBe(false);
      expect(result.verifyProblems.join(' ')).toMatch(/gap/);
    });

    it('downgrades to success:false when the timeline grew by the wrong amount', async () => {
      mockBridge.executeScript
        .mockResolvedValueOnce(insertResult(2))
        .mockResolvedValueOnce(tracksResult({}));

      const result = parse(await tools.executeTool('insert_clip', args));

      expect(result.success).toBe(false);
      expect(result.verifyProblems.join(' ')).toMatch(/expected \+4\.000s, timeline grew 2\.000s/);
    });

    it('downgrades to success:false when V and A fall out of parity', async () => {
      mockBridge.executeScript
        .mockResolvedValueOnce(insertResult(4))
        .mockResolvedValueOnce(tracksResult({ avParity: false, note: 'V1 has 3 clips, A1 has 2' }));

      const result = parse(await tools.executeTool('insert_clip', args));

      expect(result.success).toBe(false);
      expect(result.verifyProblems).toContain('V1 has 3 clips, A1 has 2');
    });
  });

  describe('export_sequence', () => {
    // Pre-fix bugs (commit 6 of PR #14):
    //   1. Wrapper accepted no presetPath and silently substituted "H.264" / "ProRes"
    //      string literals — Adobe encodeSequence requires absolute .epr path.
    //   2. Wrapper unconditionally returned {success:true} even when bridge.renderSequence
    //      reported {success:false} — false-positive that hid AME-never-received errors.

    it('rejects calls without presetPath instead of substituting a string literal', async () => {
      const result = await tools.executeTool('export_sequence', {
        sequenceId: 'seq-1',
        outputPath: '/tmp/out.mp4',
      });

      expect(result.success).toBe(false);
      expect(result.error).toMatch(/presetPath required/);
      expect(result.hint).toMatch(/\.epr/);
      expect(mockBridge.renderSequence).not.toHaveBeenCalled();
    });

    it('rejects calls without presetPath even when format is "mp4" (no H.264 fallback)', async () => {
      // Pre-fix: format=mp4 → defaultPreset="H.264" string literal sent to encodeSequence.
      const result = await tools.executeTool('export_sequence', {
        sequenceId: 'seq-1',
        outputPath: '/tmp/out.mp4',
        format: 'mp4',
      });

      expect(result.success).toBe(false);
      expect(result.error).toMatch(/presetPath required/);
      expect(mockBridge.renderSequence).not.toHaveBeenCalled();
    });

    it('propagates bridge {success:false} response instead of claiming success', async () => {
      mockBridge.renderSequence.mockResolvedValue({
        success: false,
        error: 'encodeSequence returned no jobID — preset path may be invalid or AME not connected',
        outputPath: '/tmp/out.mp4',
        presetPath: '/path/that/does/not/exist.epr',
      });

      const result = await tools.executeTool('export_sequence', {
        sequenceId: 'seq-1',
        outputPath: '/tmp/out.mp4',
        presetPath: '/path/that/does/not/exist.epr',
      });

      expect(result.success).toBe(false);
      expect(result.error).toMatch(/encodeSequence returned no jobID/);
      expect(result.sequenceId).toBe('seq-1');
    });

    it('returns success with jobID when bridge confirms AME queue accepted', async () => {
      mockBridge.renderSequence.mockResolvedValue({
        success: true,
        queued: true,
        jobID: 'job-abc-123',
        outputPath: '/tmp/out.mp4',
        presetPath: '/Users/me/preset.epr',
      });

      const result = await tools.executeTool('export_sequence', {
        sequenceId: 'seq-1',
        outputPath: '/tmp/out.mp4',
        presetPath: '/Users/me/preset.epr',
      });

      expect(result.success).toBe(true);
      expect(result.jobID).toBe('job-abc-123');
      expect(result.queued).toBe(true);
      expect(result.message).toMatch(/queued in Adobe Media Encoder/);
      expect(mockBridge.renderSequence).toHaveBeenCalledWith(
        'seq-1',
        '/tmp/out.mp4',
        '/Users/me/preset.epr',
      );
    });
  });
});
