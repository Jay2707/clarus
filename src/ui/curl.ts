const RAD = Math.PI / 180;
const ease = (t: number) => ((t = Math.min(1, Math.max(0, t))), t * t * (3 - 2 * t));

/**
 * A page rolled up from its bottom right corner over an invisible cylinder, seen from the front.
 * `p` runs from 0, flat on the screen, to 1, gone off the top. Lengths are in pixels, measured from the page's bottom edge.
 */
export function curl(width: number, screen: number, p: number) {
  const turn = ease(p / 0.55);
  const angle = 40 - 35 * turn;
  const [sin, cos] = [Math.sin(angle * RAD), Math.cos(angle * RAD)];
  const radius = Math.min(1, p * 8) * Math.min(64, 26 + width * 0.024);
  // How far the roll has come in from the corner
  const depth = turn * width * sin + Math.min(1, p * 5) * screen * (0.03 + 0.2 * p);
  const point = (x: number, up: number) => `${x.toFixed(1)}px calc(100% - ${up.toFixed(1)}px)`;

  /** Where the line that lies `s` past the roll's start crosses the page: the left or bottom edge, then the right edge. */
  const cross = (s: number) => {
    const x = width - (depth - s) / sin;
    return { left: x < 0 ? [0, (depth - s - width * sin) / cos] : [x, 0], right: [width, (depth - s) / cos] };
  };
  /** The part of the page from `s` on, as it looks once rolled. Its straight edges come out curved. */
  const rolled = (s: number) => {
    const { left, right } = cross(s);
    const corners = [left, ...(left[1] > 0 ? [[0, 0]] : []), [width, 0], right];
    return corners.slice(1).flatMap(([x1, y1], i) => {
      const [x0, y0] = corners[i];
      return Array.from({ length: 19 }, (_, n) => {
        const [x, y] = [x0 + ((x1 - x0) * n) / 18, y0 + ((y1 - y0) * n) / 18];
        const past = depth - (width - x) * sin - y * cos;
        const moved = (past < Math.PI * radius ? radius * Math.sin(past / radius) : Math.PI * radius - past) - past;
        return point(x + moved * sin, y - moved * cos);
      });
    }).join();
  };
  // A pixel over the line, so that no gap shows along the fold
  const { left, right } = cross(1);
  return {
    angle, depth, radius,
    /** How much of the bottom edge still lies on the next page */
    resting: left[0],
    /** What still lies flat */
    flat: `polygon(0 0, 100% 0, ${point(right[0], right[1])}, ${point(left[0], left[1])}${left[1] > 0 ? '' : ', 0 100%'})`,
    /** The printed side, just lifting */
    front: `polygon(${rolled(0)})`,
    /** The back of the paper, rolled over towards you */
    back: `polygon(${rolled(Math.min(depth, (Math.PI / 2) * radius))})`,
  };
}
