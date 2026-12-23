import { withoutImageUrls } from './codeExecutionTool';

const file = (name: string) => ({ fileName: name, targetFileName: name, url: `https://x/${name}`, originalFileName: name });

describe('withoutImageUrls', () => {
  it('hides the URLs of images from the model, but keeps those of other files', () => {
    const result = withoutImageUrls({ stdout: 'ok', resultFiles: [file('chart.PNG'), file('export.csv')] });
    expect(JSON.stringify(result)).not.toContain('https://x/chart.PNG');
    expect(result).toMatchObject({ stdout: 'ok', resultFiles: [{ originalFileName: 'chart.PNG' }, { url: 'https://x/export.csv' }] });
  });
});
