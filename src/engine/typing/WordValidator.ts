export class WordValidator {
  public nextChar(word: string, typedIndex: number): string | null {
    if (typedIndex < 0 || typedIndex >= word.length) {
      return null;
    }
    return word[typedIndex] ?? null;
  }

  public isComplete(word: string, typedIndex: number): boolean {
    return typedIndex >= word.length && word.length > 0;
  }

  public remaining(word: string, typedIndex: number): string {
    if (typedIndex <= 0) {
      return word;
    }
    return word.slice(typedIndex);
  }
}
