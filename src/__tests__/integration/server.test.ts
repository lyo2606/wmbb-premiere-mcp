/**
 * Integration tests for the MCP building blocks
 */

import { PremiereProBridge } from '../../bridge/index.js';
import { PremiereProTools } from '../../tools/index.js';
import { PremiereProResources } from '../../resources/index.js';
import { PremiereProPrompts } from '../../prompts/index.js';

jest.mock('../../bridge/index.js');

describe('MCP Adobe Premiere Pro Integration', () => {
  let mockBridge: jest.Mocked<PremiereProBridge>;
  let tools: PremiereProTools;
  let resources: PremiereProResources;
  let prompts: PremiereProPrompts;

  beforeEach(() => {
    mockBridge = new PremiereProBridge() as jest.Mocked<PremiereProBridge>;
    tools = new PremiereProTools(mockBridge);
    resources = new PremiereProResources(mockBridge);
    prompts = new PremiereProPrompts();
    jest.clearAllMocks();
  });

  it('exposes a healthy tool, resource, and prompt catalog', () => {
    expect(tools.getAvailableTools().length).toBe(26);
    expect(resources.getAvailableResources().length).toBe(13);
    expect(prompts.getAvailablePrompts().map((p) => p.name).sort()).toEqual([
      'caption_review_workflow',
      'cut_edit_workflow',
    ]);
  });

  it('executes a read-only tool through the shared bridge', async () => {
    mockBridge.executeScript.mockResolvedValue({
      success: true,
      items: [],
      bins: [],
      totalItems: 0,
      totalBins: 0
    });

    const result = await tools.executeTool('list_project_items', {});

    expect(result.success).toBe(true);
    expect(mockBridge.executeScript).toHaveBeenCalled();
  });

  it('reads resources through the shared bridge', async () => {
    mockBridge.executeScript.mockResolvedValue({
      id: 'proj-123',
      name: 'Test Project'
    });

    const result = await resources.readResource('premiere://project/info');

    expect(result.name).toBe('Test Project');
  });

  it('generates prompts', async () => {
    const result = await prompts.getPrompt('cut_edit_workflow', {
      sequence_id: 'seq-1'
    });

    expect(result.description).toBeTruthy();
    expect(result.messages.length).toBeGreaterThan(0);
  });
});
