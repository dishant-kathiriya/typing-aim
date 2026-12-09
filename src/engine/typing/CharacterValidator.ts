export class CharacterValidator {
  public isPrintableKey(key: string): boolean {
    if (key.length !== 1) {
      return false;
    }
    const code = key.charCodeAt(0);
    // Printable ASCII range (space 0x20 through tilde 0x7E)
    return code >= 0x20 && code <= 0x7e;
  }

  public isMatch(expected: string, actual: string): boolean {
    return expected === actual;
  }
}
