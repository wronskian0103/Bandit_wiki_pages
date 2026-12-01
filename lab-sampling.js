(() => {
  'use strict';

  const fmt = (value, digits = 3) => Number(value.toFixed(digits)).toString();
  const percent = value => fmt(100 * value, 2) + '%';
  const field = (id, label, min, max, value, step = 1) =>
    `<div><label for="${id}">${label}</label><input type="number" id="${id}" min="${min}" max="${max}" step="${step}" value="${value}" required></div>`;

  function renderStopping() {
    return `<h2>Optional stopping and the sample mean</h2>
      <p>Two observers watch the same Bernoulli draws. One always takes two draws. The other stops if the first draw succeeds and takes the second draw if it fails. How does the stopping rule change the final sample mean?</p>
      <form class="lab-panel lab-settings sampling-settings" id="sampling-form">
        <div class="lab-number-grid">
          ${field('sampling-p', 'Success probability p', 0, 1, 0.5, 0.01)}
          ${field('sampling-reps', 'Pairs of runs', 1, 100000, 10000)}
          ${field('sampling-seed', 'Random seed', 0, 4294967295, 42)}
        </div>
        <button class="button primary" type="submit">Run paired experiment</button>
      </form>
      <div class="lab-panel sampling-results" id="sampling-out"></div>`;
  }

  function rewardStream(seed) {
    // Mulberry32, with the same 32-bit update as the policy comparison.
    let state = seed;
    return p => {
      state = (state + 0x6d2b79f5) >>> 0;
      let x = Math.imul(state ^ (state >>> 15), state | 1);
      x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
      return Number(((x ^ (x >>> 14)) >>> 0) / 4294967296 < p);
    };
  }

  function runStopping(p, runs, seed) {
    const draw = rewardStream(seed);
    const fixed = [0, 0, 0];
    const stopped = [0, 0, 0];
    for (let i = 0; i < runs; i++) {
      const first = draw(p);
      const second = draw(p);
      fixed[first + second]++;
      stopped[first === 1 ? 2 : second]++;
    }
    return [
      {name: 'Fixed two draws', counts: fixed, masses: [(1-p)**2, 2*p*(1-p), p*p], mean: p},
      {name: 'Stop on first-draw success', counts: stopped, masses: [(1-p)**2, p*(1-p), p], mean: p + p*(1-p)/2}
    ];
  }

  function stoppingTable(rules, runs) {
    const rows = rules.map(({name, counts, masses, mean}, index) => {
      const empiricalMean = (counts[1] / 2 + counts[2]) / runs;
      const bars = counts.map((count, bin) => {
        const share = count / runs;
        return `<td><span class="sampling-bar sampling-rule-${index}" aria-hidden="true"><i style="width:${share * 100}%"></i><b style="left:${masses[bin] * 100}%"></b></span><span>${percent(share)} / ${percent(masses[bin])}</span></td>`;
      });
      return `<tr><th scope="row">${name}</th>${bars.join('')}<td>${fmt(empiricalMean, 4)} / ${fmt(mean, 4)}</td></tr>`;
    });
    return `<div class="sampling-table-wrap" tabindex="0" role="region" aria-label="Distribution of final sample means"><table class="sampling-table">
      <caption>Observed / exact values</caption>
      <thead><tr><th scope="col">Stopping rule</th><th scope="col">Mean = 0</th><th scope="col">Mean = ½</th><th scope="col">Mean = 1</th><th scope="col">Average mean</th></tr></thead>
      <tbody>${rows.join('')}</tbody></table></div>`;
  }

  function mountStopping(root) {
    const form = root.querySelector('#sampling-form');
    const output = root.querySelector('#sampling-out');
    function update() {
      const p = Number(root.querySelector('#sampling-p').value);
      const runs = Number(root.querySelector('#sampling-reps').value);
      const seed = Number(root.querySelector('#sampling-seed').value);
      const rules = runStopping(p, runs, seed);
      const bias = p * (1 - p) / 2;
      output.innerHTML = `<h3>Distribution of the final sample mean</h3>
        <p role="status">${runs.toLocaleString('en-US')} paired runs at p = ${fmt(p)} with seed ${seed}. Each bar shows the observed share of runs and its tick marks the exact probability.</p>
        ${stoppingTable(rules, runs)}
        <p>Only a success followed by a failure changes the two observers’ estimates. Its probability is <i>p</i>(1 − <i>p</i>). The stopped estimate on that pair is 1 and the fixed estimate is ½. The exact upward bias is therefore <i>p</i>(1 − <i>p</i>)/2 = <strong>${fmt(bias, 5)}</strong>.</p>`;
    }
    form.addEventListener('submit', event => { event.preventDefault(); update(); });
    update();
  }

  const gaps = [0, 0.02, 0.05, 0.1, 0.2, 0.4, 0.8, 1];

  function renderEtc() {
    return `<h2>Explore-then-commit regret heatmap</h2>
      <p>Pull each of two Bernoulli arms <i>m</i> times, then use the arm with the larger sample mean for the remaining rounds. Flip a fair coin on a tie. Which exploration budget gives the smallest expected pseudo-regret at each gap?</p>
      <form class="lab-panel lab-settings sampling-settings" id="etcmap-form">
        <div class="lab-number-grid">${field('etcmap-horizon', 'Horizon T (rounds)', 2, 512, 128)}</div>
        <button class="button primary" type="submit">Update heatmap</button>
      </form>
      <div class="lab-panel sampling-results">
        <h3>Expected pseudo-regret</h3>
        <p>Each row fixes the gap Δ between arm means (1 − Δ)/2 and (1 + Δ)/2. Stronger shading indicates greater regret on this heatmap. Select a cell to inspect its two costs.</p>
        <div class="sampling-table-wrap" tabindex="0" role="region" aria-label="Explore-then-commit regret heatmap" id="etcmap-grid"></div>
        <div class="etcmap-detail" id="etcmap-detail" aria-live="polite" aria-atomic="true"></div>
      </div>`;
  }

  function errorProbability(gap, m) {
    if (gap === 0) return 0.5; // probability of choosing the designated second-best label
    const p = (1 + gap) / 2;
    // Better-arm successes plus worse-arm failures have a Binomial(2m, p) law.
    // Start at the tie, then sum the lower tail via adjacent probability ratios.
    let middle = 1;
    for (let i = 1; i <= m; i++) middle *= (4 - 2 / i) * p * (1 - p);
    let term = middle;
    let error = middle / 2;
    for (let k = m; k > 0; k--) {
      term *= (k / (2*m-k+1)) * ((1-p) / p);
      error += term;
    }
    return error;
  }

  function costs(gap, m, horizon) {
    const error = errorProbability(gap, m);
    const explore = m * gap;
    const commit = (horizon - 2*m) * gap * error;
    return {error, explore, commit, total: explore + commit};
  }

  function renderDetail(gap, m, horizon) {
    const {error, explore, commit, total} = costs(gap, m, horizon);
    const remaining = horizon - 2*m;
    let choice;
    if (remaining === 0) choice = 'Exploration uses all rounds, so there is no commitment decision.';
    else if (gap === 0) choice = 'Both arms are optimal. Every commitment decision earns the same expected reward.';
    else choice = `The probability of committing to the worse arm, including half the probability of a tie, is <strong>${error > 0 && error < 0.0001 ? (error * 100).toExponential(2) + '%' : percent(error)}</strong>.`;
    return `<h3>Gap ${fmt(gap)} · ${m} exploration pull${m === 1 ? '' : 's'} per arm · ${horizon} rounds</h3>
      <dl class="etcmap-costs">
        <div><dt>Exploration cost</dt><dd>${fmt(explore, 4)}</dd></div>
        <div><dt>Commitment cost</dt><dd>${fmt(commit, 4)}</dd></div>
        <div><dt>Total expected pseudo-regret</dt><dd>${fmt(total, 4)}</dd></div>
      </dl><p>Exploration contributes <i>m</i>Δ. The remaining ${remaining} rounds contribute ${remaining} × Δ × the probability of choosing the worse arm when the means differ. ${choice}</p>`;
  }

  function mountEtc(root) {
    const form = root.querySelector('#etcmap-form');
    const grid = root.querySelector('#etcmap-grid');
    const detail = root.querySelector('#etcmap-detail');
    let gap = 0.2;
    let m = 8;
    let horizon;
    let selected;

    function choose(button) {
      if (selected) selected.setAttribute('aria-pressed', 'false');
      selected = button;
      selected.setAttribute('aria-pressed', 'true');
      gap = Number(button.getAttribute('data-gap'));
      m = Number(button.getAttribute('data-budget'));
      detail.innerHTML = renderDetail(gap, m, horizon);
    }

    function update() {
      horizon = Number(root.querySelector('#etcmap-horizon').value);
      const limit = Math.floor(horizon / 2);
      const budgets = [];
      for (let i = 1; i <= limit; i *= 2) budgets.push(i);
      if (budgets[budgets.length - 1] !== limit) budgets.push(limit);
      if (!budgets.includes(m)) m = limit;
      const values = gaps.map(g => budgets.map(b => costs(g, b, horizon).total));
      const largest = Math.max(...values.flat());
      const rows = gaps.map((g, i) => {
        const cells = budgets.map((b, j) => {
          const value = values[i][j];
          const intensity = Math.round(46 * Math.sqrt(value / largest));
          return `<td><button type="button" data-gap="${g}" data-budget="${b}" aria-pressed="false" aria-label="Gap ${g}, ${b} pulls per arm, expected regret ${fmt(value, 4)}" style="--etcmap-tint:${intensity}%">${fmt(value, 2)}</button></td>`;
        });
        return `<tr><th scope="row">${fmt(g)}</th>${cells.join('')}</tr>`;
      });
      grid.innerHTML = `<table class="etcmap-table"><caption>Exploration pulls per arm, T = ${horizon}</caption><thead><tr><th scope="col">Gap Δ</th>${budgets.map(b => `<th scope="col">${b}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
      selected = null;
      grid.querySelectorAll('button').forEach(button => {
        button.addEventListener('click', () => choose(button));
        if (Number(button.getAttribute('data-gap')) === gap && Number(button.getAttribute('data-budget')) === m) choose(button);
      });
    }
    form.addEventListener('submit', event => { event.preventDefault(); update(); });
    update();
  }

  window.BanditSampling = {
    stopping: {render: renderStopping, mount: mountStopping},
    etc: {render: renderEtc, mount: mountEtc}
  };
})();
