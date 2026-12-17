/** "Alice" → "Alice's", "Shadow Archives" → "Shadow Archives'". */
export const possessive = (name: string) =>
  /s$/i.test(name) ? `${name}'` : `${name}'s`;
