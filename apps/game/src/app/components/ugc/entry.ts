// Nơi khác muốn mở thẳng tab Ra Đề của màn Câu Đố thì gọi showUgcTab() rồi chuyển màn.
let asked = false;

export const showUgcTab = (): void => { asked = true; };

export function ugcTabAsked(): boolean {
  const a = asked;
  asked = false;
  return a;
}
