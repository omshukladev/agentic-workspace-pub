// The model may invent citations. Every numeric marker is checked against the retrieved source
// list before it reaches the client. Partial markers are held until the closing bracket arrives,
// so a citation split across stream chunks is still validated.
export function createCitationStream(sourceCount: number) {
  let buffer = "";
  let valid = 0;
  let invalid = 0;

  const rewrite = (text: string) =>
    text.replace(/\[(\d+(?:\s*,\s*\d+)*)\]/g, (match, group: string) => {
      const numbers = group
        .split(",")
        .map((value) => Number(value.trim()))
        .filter((value) => Number.isInteger(value));

      const keep = numbers.filter((value) => value >= 1 && value <= sourceCount);
      valid += keep.length;
      invalid += numbers.length - keep.length;

      return keep.length ? `[${keep.join(", ")}]` : "";
    });

  return {
    push(delta: string) {
      buffer += delta;

      const lastOpen = buffer.lastIndexOf("[");
      const lastClose = buffer.lastIndexOf("]");
      let emit = buffer;

      if (lastOpen > lastClose) {
        emit = buffer.slice(0, lastOpen);
        buffer = buffer.slice(lastOpen);
      } else {
        buffer = "";
      }

      return rewrite(emit);
    },
    flush() {
      const text = rewrite(buffer);
      buffer = "";
      return { text, valid, invalid };
    },
    counts() {
      return { valid, invalid };
    },
  };
}
