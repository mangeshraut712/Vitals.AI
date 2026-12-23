import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi, beforeEach } from 'vitest';

const mockGenerateText = vi.fn();
const mockStreamText = vi.fn();

vi.mock('ai', () => ({
  generateText: (...args: unknown[]) => mockGenerateText(...args),
  streamText: (...args: unknown[]) => mockStreamText(...args),
  isStepCount: (count: number) => () => count,
  tool: (definition: unknown) => definition,
}));

vi.mock('@ai-sdk/openai', () => {
  const mockModel = vi.fn(() => ({
    generateText: mockGenerateText,
  }));
  return {
    createOpenAI: vi.fn(() => mockModel),
  };
});

import { queryHealthAgent } from '../health-agent';

describe('queryHealthAgent', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.OPENROUTER_API_KEY = 'test-key';
  });

  it('removes unverified source URLs from agent output', async () => {
    mockGenerateText.mockResolvedValue({
      text: 'Sources: https://example.com/article and https://www.nih.gov/health-information',
    });

    const result = await queryHealthAgent('What does this mean?', 'context');

    expect(result.error).toBeUndefined();
    expect(result.content).toContain('[source-removed]');
    expect(result.content).toContain('https://www.nih.gov/health-information');
    expect(result.content).toContain('unverified links were removed');
  });

  it('runs local tools when API key is missing', async () => {
    delete process.env.OPENROUTER_API_KEY;

    const result = await queryHealthAgent('What is my CRP?', 'context');

    expect(result.error).toBeUndefined();
    expect(result.content).toContain('Offline mode');
    expect(result.content).toContain('lookupBiomarker');
  });
});

describe('HEALTH_SYSTEM_PROMPT reference floors', () => {
  it('keeps WBC and alkaline phosphatase optimal floors inside the lab range', () => {
    const source = readFileSync(path.join(process.cwd(), 'src/lib/agent/health-agent.ts'), 'utf8');

    expect(source).toContain('Alkaline Phosphatase: 44-70 U/L');
    expect(source).toContain('WBC: 4.5-6.0 10³/µL');
    expect(source).not.toContain('Alkaline Phosphatase: 40-70 U/L');
    expect(source).not.toContain('WBC: 4.0-6.0 10³/µL');
  });
});
