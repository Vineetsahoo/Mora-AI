// A split of rolling digit reels. The HUD, the loader and the room's wall clock all show the same minute.
export function createClock(el) {
  const reels = [];
  for (const slot of '00:00') {
    const cell = document.createElement('span');
    cell.setAttribute('aria-hidden', 'true');
    if (slot === ':') {
      cell.className = 'colon';
      cell.textContent = ':';
    } else {
      cell.className = 'cell';
      const reel = document.createElement('span');
      reel.className = 'reel';
      reel.innerHTML = [...'01234567890'].map((d) => `<i>${d}</i>`).join('');
      cell.append(reel);
      reels.push(reel);
    }
    el.append(cell);
  }
  let last = -1;
  /** minutes since midnight, fractional: the last digit rolls, the others follow only as it passes 9. */
  return function show(minutes) {
    if (minutes === last) return;
    last = minutes;
    const roll = Math.max(0, minutes % 1);
    const whole = Math.floor(minutes);
    const h = Math.floor(whole / 60);
    const m = whole % 60;
    const carry1 = m % 10 === 9 ? roll : 0;
    const carry2 = m === 59 ? roll : 0;
    const carry3 = m === 59 && h % 10 === 9 ? roll : 0;
    [Math.floor(h / 10) + carry3, (h % 10) + carry2, Math.floor(m / 10) + carry1, (m % 10) + roll].forEach((n, i) => {
      reels[i].style.transform = `translateY(${(-n * 100) / 11}%)`;
    });
  };
}
