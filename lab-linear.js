(() => {
  'use strict';

  const horizon = 60;
  const noise = 0.25;
  const normBound = 0.5;
  const delta = 0.05;
  const names = ['A', 'B', 'C', 'D'];

  function makeArms(angle) {
    return [0, angle, 120, -65].map((degrees, i) => {
      const radians = degrees * Math.PI / 180;
      const x = Math.cos(radians);
      const y = Math.sin(radians);
      return {name: names[i], degrees, x, y, mean: 0.42 * x + 0.20 * y};
    });
  }

  // Index the noise by arm and pull count so replay and both policies agree.
  function reward(seed, arm, count) {
    const index = arm * horizon + count;
    let value = (seed + Math.imul(index + 1, 0x9e3779b9)) >>> 0;
    value = Math.imul(value ^ (value >>> 16), 0x85ebca6b);
    value = Math.imul(value ^ (value >>> 13), 0xc2b2ae35);
    return ((value ^ (value >>> 16)) >>> 31) ? noise : -noise;
  }

  function initialState() {
    return {counts: names.map(() => 0), totals: names.map(() => 0), last: null, regret: 0};
  }

  function linearBounds(arms, state) {
    let xx = 1, xy = 0, yy = 1, bx = 0, by = 0;
    arms.forEach(({x, y}, i) => {
      const count = state.counts[i];
      xx += count * x * x;
      xy += count * x * y;
      yy += count * y * y;
      bx += state.totals[i] * x;
      by += state.totals[i] * y;
    });
    const det = xx * yy - xy * xy;
    const thetaX = (yy * bx - xy * by) / det;
    const thetaY = (xx * by - xy * bx) / det;
    const radius = normBound + noise * Math.sqrt(Math.log(det) + 2 * Math.log(1 / delta));
    return arms.map(({x, y}) => ({
      estimate: x * thetaX + y * thetaY,
      width: radius * Math.sqrt((yy * x * x - 2 * xy * x * y + xx * y * y) / det)
    }));
  }

  function independentBounds(arms, state) {
    return arms.map((_, i) => {
      const count = state.counts[i];
      if (count === 0) return {estimate: null, width: Infinity};
      return {
        estimate: state.totals[i] / count,
        width: noise * Math.sqrt(2 * Math.log(2 * arms.length * horizon / delta) / count)
      };
    });
  }

  function nextArm(bounds) {
    let best = -Infinity, pick = 0;
    bounds.forEach(({estimate, width}, i) => {
      const score = estimate === null ? Infinity : estimate + width;
      if (score > best + 1e-12) { best = score; pick = i; }
    });
    return pick;
  }

  function simulate(arms, seed, rounds, boundsFor) {
    const state = initialState();
    const bestMean = Math.max(...arms.map(arm => arm.mean));
    let bounds = boundsFor(arms, state);
    for (let t = 0; t < rounds; t++) {
      const arm = nextArm(bounds);
      const outcome = arms[arm].mean + reward(seed, arm, state.counts[arm]);
      state.counts[arm]++;
      state.totals[arm] += outcome;
      state.regret += bestMean - arms[arm].mean;
      state.last = {arm, outcome};
      bounds = boundsFor(arms, state);
    }
    return {state, bounds, next: nextArm(bounds)};
  }

  function format(value) {
    return (Math.abs(value) < 0.0005 ? 0 : value).toFixed(3);
  }

  function diagram(arms) {
    const directions = arms.filter((arm, i) => i !== 1 || arm.degrees !== 0);
    const vectors = directions.map(arm => {
      const label = arm.name === 'A' && arms[1].degrees === 0 ? 'A, B' : arm.name;
      const x = 113 + 65 * arm.x, y = 85 - 65 * arm.y;
      return `<g><line class="linear-vector" x1="113" y1="85" x2="${x}" y2="${y}"></line>
        <circle cx="${x}" cy="${y}" r="3"></circle>
        <text x="${113 + 83 * arm.x}" y="${89 - 78 * arm.y}" text-anchor="middle">${label}</text></g>`;
    }).join('');
    return `<svg viewBox="0 0 226 174" role="img" aria-label="Unit feature vectors. ${arms.map(a => `${a.name} at ${a.degrees} degrees`).join(', ')}.">
      <circle class="linear-circle" cx="113" cy="85" r="65"></circle>
      <path class="linear-axis" d="M28 85h170 M113 8v154"></path>${vectors}</svg>`;
  }

  function panel(title, arms, result, round) {
    const {state, bounds, next} = result;
    const last = state.last;
    const rows = arms.map((arm, i) => {
      const {estimate, width} = bounds[i];
      const interval = estimate === null ? 'Unbounded' : `[${format(estimate - width)}, ${format(estimate + width)}]`;
      return `<tr><th scope="row">${arm.name}</th><td>${state.counts[i]}</td><td>${estimate === null ? '—' : format(estimate)}</td><td>${interval}</td></tr>`;
    }).join('');
    return `<section class="linear-policy"><h3>${title}</h3>
      <p>${last ? `Pulled <strong>${names[last.arm]}</strong> and observed ${format(last.outcome)}.` : 'No pulls yet.'}
        ${round < horizon ? `Next choice <strong>${names[next]}</strong>.` : 'Run complete.'}</p>
      <div class="lab-table-wrap"><table class="lab-table"><caption>${title} after ${round} ${round === 1 ? 'pull' : 'pulls'}</caption>
        <thead><tr><th scope="col">Arm</th><th scope="col">Pulls</th><th scope="col">Estimate</th><th scope="col">95% interval</th></tr></thead>
        <tbody>${rows}</tbody></table></div>
      <p>Cumulative pseudo-regret <strong>${format(state.regret)}</strong></p></section>`;
  }

  function render() {
    return `<h2>Learning across arms with LinUCB</h2>
      <p>Both policies start by pulling A. Look at B after that first pull. Move its direction from 0° to 90° to see how much of A’s observation carries over.</p>
      <div class="linear-lab">
        <div class="linear-setup">
          <div><label for="linear-angle">Angle between A and B <output id="linear-degrees" for="linear-angle">15°</output></label>
            <input type="range" id="linear-angle" min="0" max="90" step="15" value="15">
            <label for="linear-seed">Reward seed</label>
            <select id="linear-seed"><option value="42" selected>42</option><option value="17">17</option><option value="73">73</option></select></div>
          <figure><div id="linear-diagram"></div><figcaption>Arm feature vectors</figcaption></figure>
          <div class="lab-table-wrap" id="linear-truth"></div>
        </div>
        <div class="linear-steps"><button type="button" id="linear-back">Previous round</button>
          <label for="linear-round">Completed rounds <output for="linear-round" id="linear-count">1 / ${horizon}</output></label>
          <button type="button" id="linear-next">Next round</button></div>
        <input type="range" id="linear-round" min="0" max="${horizon}" step="1" value="1">
        <div id="linear-results"></div>
        <details class="lab-method"><summary>Reward model and confidence intervals</summary><div>
          <p>Each arm has unit feature vector x and mean xᵀθ, with θ = (0.42, 0.20). Each pull adds independent noise of +0.25 or −0.25 with equal probability. A seed replays the same noise on each arm’s j-th pull for both policies. The policies see only their own chosen rewards. Pseudo-regret adds the difference between the best arm’s true mean and the chosen arm’s true mean at each round.</p>
          <p>LinUCB is given the features and the bound ‖θ‖₂ ≤ S = 0.5. After the observed pulls, its ridge estimate is θ̂ = V⁻¹Σ xᵢrᵢ with V = I + Σ xᵢxᵢᵀ. Its interval for x is centered at xᵀθ̂ with half-width (S + R√(log det V + 2 log(1/δ)))√(xᵀV⁻¹x), for R = 0.25 and δ = 0.05. <a href="https://proceedings.neurips.cc/paper_files/paper/2011/file/e1d5be1c7f2f456670de3d53c7b54f4a-Paper.pdf#page=4">Abbasi-Yadkori, Pál and Szepesvári, Theorem 2 (2011)</a>.</p>
          <p>Per-arm UCB starts with an unbounded interval on every arm. After n pulls of one arm its center is that arm’s sample mean and its half-width is R√(2 log(2KT/δ)/n), using K = 4 arms and T = ${horizon} rounds. This follows by applying the two-sided sub-Gaussian tail bound to all KT arm and sample-count pairs. Under the reward model, each policy’s intervals cover every arm mean throughout the run with probability at least 95%. Both policies choose the highest upper endpoint and break ties in alphabetical order.</p>
        </div></details>
      </div>`;
  }

  function mount(root) {
    const get = id => root.querySelector('#linear-' + id);
    const angle = get('angle'), seed = get('seed'), roundInput = get('round');
    const back = get('back'), next = get('next');
    function update() {
      const round = Number(roundInput.value);
      const arms = makeArms(Number(angle.value));
      const seedValue = Number(seed.value);
      get('degrees').textContent = angle.value + '°';
      angle.setAttribute('aria-valuetext', angle.value + ' degrees');
      get('count').textContent = round + ' / ' + horizon;
      roundInput.setAttribute('aria-valuetext', round + ' of ' + horizon + ' rounds completed');
      get('diagram').innerHTML = diagram(arms);
      get('truth').innerHTML = `<table class="lab-table"><caption>Reward model</caption>
        <thead><tr><th scope="col">Arm</th><th scope="col">Direction</th><th scope="col">True mean</th></tr></thead>
        <tbody>${arms.map(a => `<tr><th scope="row">${a.name}</th><td>${a.degrees}°</td><td>${format(a.mean)}</td></tr>`).join('')}</tbody></table>`;
      const results = panel('LinUCB', arms, simulate(arms, seedValue, round, linearBounds), round)
        + panel('Per-arm UCB', arms, simulate(arms, seedValue, round, independentBounds), round);
      get('results').innerHTML = results;
      back.disabled = round === 0;
      next.disabled = round === horizon;
    }
    function step(amount) {
      roundInput.value = String(Math.max(0, Math.min(horizon, Number(roundInput.value) + amount)));
      update();
    }
    back.addEventListener('click', () => step(-1));
    next.addEventListener('click', () => step(1));
    angle.addEventListener('input', update);
    seed.addEventListener('change', update);
    roundInput.addEventListener('input', update);
    update();
  }

  window.BanditLinear = {render, mount};
})();
