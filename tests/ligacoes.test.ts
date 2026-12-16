import { describe, expect, it } from 'vitest';
import { normalizarUrl, origemUrl } from '../src/lib/ligacoes';

describe('links de documentos', () => {
  it('aceita links com e sem https', () => {
    expect(normalizarUrl('escola.sharepoint.com/sites/12M')).toBe('https://escola.sharepoint.com/sites/12M');
    expect(normalizarUrl(' https://1drv.ms/f/abc ')).toBe('https://1drv.ms/f/abc');
    expect(normalizarUrl('atas')).toBeNull();
    expect(normalizarUrl('javascript:alert(1)')).toBeNull();
    expect(normalizarUrl('')).toBeNull();
  });
  it('diz de onde é o documento', () => {
    expect(origemUrl('https://agrupamento-my.sharepoint.com/:f:/g/personal/x')).toBe('OneDrive');
    expect(origemUrl('https://agrupamento.sharepoint.com/sites/DT')).toBe('SharePoint');
    expect(origemUrl('https://teams.microsoft.com/l/channel/1')).toBe('Teams');
    expect(origemUrl('https://drive.google.com/drive/folders/1')).toBe('Google Drive');
    expect(origemUrl('https://www.dge.mec.pt/x')).toBe('dge.mec.pt');
  });
});
