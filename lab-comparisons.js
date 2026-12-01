/* Interactive comparisons for the wiki's bandit experiment lab. */
(function comparisonPanels() {
  'use strict';

  const fmt = value => value.toLocaleString('en-US', { maximumFractionDigits: 2 });
  const fields = {
    moss: [
      ['arms', 'Arms (K)', 2, 10, 5], ['horizon', 'Rounds (n)', 2, 2000, 600],
      ['gap', 'Mean gap (Δ)', 0, 1, 0.2, 0.01], ['repetitions', 'Repetitions', 1, 100, 50],
      ['seed', 'Random seed', 0, 4294967295, 42]
    ],
    adversarial: [
      ['horizon', 'Rounds (n)', 10, 2000, 600], ['switchPercent', 'First phase (%)', 10, 90, 55],
      ['repetitions', 'Repetitions', 1, 500, 200], ['seed', 'Random seed', 0, 4294967295, 42]
    ]
  };

  const descriptions = {
    moss: {
      title: 'UCB versus MOSS',
      intro: 'How many pulls does an exploration bonus cost? Give one Bernoulli arm a lead of Δ over K − 1 identical rivals, then compare how often each policy returns to those rivals.',
      settings: 'Bernoulli arms', help: 'Arm 1 has mean (1 + Δ)/2. Each other arm has mean (1 − Δ)/2. Set Δ to zero to see what happens when every arm is optimal.',
      heading: 'Cumulative pseudo-regret'
    },
    adversarial: {
      title: 'Exp3 versus Exp3-IX',
      intro: 'When the winning arm switches, how large can regret become across random runs? Both policies play the same two-arm reward table, fixed before the first round.',
      settings: 'Switching reward table', help: 'Before the switch, arms 1 and 2 pay 1 and 0. After it, they pay 0 and 1. Only the reward of the selected arm reaches the policy.',
      heading: 'Distribution of realized regret'
    }
  };

  function render(id) {
    const { title, intro, settings, help, heading } = descriptions[id];
    const inputs = fields[id].map(([key, name, min, max, value, step = 1]) =>
      `<div><label for="cmp-${key}">${name}</label><input id="cmp-${key}" type="number" required min="${min}" max="${max}" step="${step}" value="${value}"></div>`
    ).join('');
    return `<h2>${title}</h2><p>${intro}</p>
      <div class="lab-workbench comparison-workbench">
        <form class="lab-panel lab-settings" id="cmp-form" novalidate>
          <h3>${settings}</h3><p>${help}</p><div class="lab-number-grid">${inputs}</div>
          <p class="lab-error" id="cmp-error" role="alert" hidden></p>
          <button type="submit" class="button lab-run">Run comparison</button>
          <p id="cmp-status" class="lab-status" role="status" aria-live="polite"></p>
        </form>
        <section class="lab-panel lab-overview" aria-labelledby="cmp-heading"><h3 id="cmp-heading">${heading}</h3><div id="cmp-result"></div></section>
      </div>`;
  }

  const quarters = [0, 0.25, 0.5, 0.75, 1];

  function chart({ series, lo, hi, ymax, percent, xLabel, yLabel, alt }) {
    const x = value => 1000 * (value - lo) / (hi - lo);
    const y = value => 240 * (1 - value / ymax);
    const ticks = [...new Set([lo, Math.round((lo + hi) / 2), hi])];
    const legend = series.map(({ name }, i) =>
      `<span class="lab-key"><i class="lab-swatch lab-line-${i ? 'etc' : 'ucb'}" aria-hidden="true"></i>${name}</span>`).join('');
    const curves = series.map(({ points }, i) => {
      const pairs = points.map(([a, b]) => `${x(a).toFixed(2)},${y(b).toFixed(2)}`).join(' ');
      return `<polyline class="lab-line-${i ? 'etc' : 'ucb'}" points="${pairs}" fill="none" stroke-width="2.6" ${i ? 'stroke-dasharray="7 4"' : ''} vector-effect="non-scaling-stroke"/>`;
    }).join('');
    return `<figure class="lab-chart"><figcaption><strong>${yLabel}</strong><span>${legend}</span></figcaption>
      <div class="lab-plot" role="img" aria-label="${alt}">
      <div class="lab-y-ticks" aria-hidden="true">${quarters.map(q => `<span style="top:${100 * (1 - q)}%">${percent ? Math.round(100 * q) + '%' : fmt(q * ymax)}</span>`).join('')}</div>
      <div class="lab-plot-area"><svg aria-hidden="true" viewBox="0 0 1000 240" preserveAspectRatio="none">
      ${quarters.map(q => `<line class="lab-grid-line" x1="0" x2="1000" y1="${240 * q}" y2="${240 * q}" vector-effect="non-scaling-stroke"/>`).join('')}${curves}</svg>
      <div class="lab-x-ticks" aria-hidden="true">${ticks.map(t => `<span style="left:${x(t) / 10}%">${fmt(t)}</span>`).join('')}</div>
      </div></div><div class="lab-axis-label">${xLabel}</div></figure>`;
  }

  function table(caption, headings, rows) {
    const head = headings.map(label => `<th scope="col">${label}</th>`).join('');
    const body = rows.map(([label, ...values]) =>
      `<tr><th scope="row">${label}</th>${values.map(v => `<td>${v}</td>`).join('')}</tr>`).join('');
    return `<div class="lab-table-wrap"><table class="lab-table"><caption>${caption}</caption><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
  }

  function mossResult({ arms, horizon, gap, repetitions, seed }) {
    const means = Array(arms).fill((1 - gap) / 2);
    means[0] = (1 + gap) / 2;
    const { results } = window.BanditExperiment.run({ means, horizon, repetitions, seed, m: 1, policies: ['ucb', 'moss'] });
    const series = results.map(r => ({ name: r.policy.toUpperCase(), points: r.regretCurve.map((v, t) => [t, v]) }));
    const totals = results.map(r => r.regretCurve[horizon]);
    const summary = `At round ${horizon}, mean pseudo-regret is ${fmt(totals[0])} for UCB and ${fmt(totals[1])} for MOSS.`;
    const plot = chart({ series, lo: 0, hi: horizon, ymax: Math.max(1, Math.ceil(Math.max(...totals))),
      yLabel: 'Mean cumulative pseudo-regret', xLabel: 'Round', alt: summary });
    const allocations = means.map((mean, i) => [i + 1, mean.toFixed(3), ...results.map(r => fmt(r.meanPulls[i]))]);
    return `<p>Each pull adds the gap between the best mean and the chosen arm’s mean. The curves average this running total over ${fmt(repetitions)} runs.</p>
      ${plot}<p>${summary}</p>
      ${table('Mean pulls per arm', ['Arm', 'True mean', 'UCB pulls', 'MOSS pulls'], allocations)}
      <details class="lab-method"><summary>How the bonuses differ</summary><div>
      <p>Both policies try every arm once, then add a bonus to each arm’s sample mean. For an arm with s pulls, UCB adds √(4 log(n)/s) and MOSS adds √(4 max{0, log(n/(Ks))}/s). At s ≥ n/K the MOSS bonus reaches zero.</p>
      <p>Within a run, each policy sees the same reward on its j-th pull of a given arm. Each breaks ties uniformly. Comparing different values of Δ explores a family of instances. A minimax bound concerns the worst case over instances.</p></div></details>`;
  }

  function distributionPoints(values, lo, hi) {
    const sorted = values.slice().sort((a, b) => a - b);
    const points = [[lo, 0]];
    let i = 0;
    while (i < sorted.length) {
      const value = sorted[i];
      points.push([value, i / sorted.length]);
      do { i++; } while (i < sorted.length && sorted[i] === value);
      points.push([value, i / sorted.length]);
    }
    points.push([hi, 1]);
    return points;
  }

  function adversarialResult({ horizon, switchPercent, repetitions, seed }) {
    const firstPhase = Math.round(horizon * switchPercent / 100);
    const { eta, results } = window.BanditExperiment.runSwitching({ horizon, firstPhase, repetitions, seed });
    const rewards = [firstPhase, horizon - firstPhase];
    const best = Math.max(...rewards);
    const comparator = rewards[0] === rewards[1] ? 'Both fixed arms tie' : `Arm ${rewards.indexOf(best) + 1} is best in hindsight`;
    const all = results.flatMap(r => r.regrets);
    // A one-unit margin makes even a degenerate distribution visible.
    const lo = Math.min(...all) - 1;
    const hi = Math.max(...all) + 1;
    const summary = results.map(r => `${r.name} has empirical 95th percentile ${r.p95}`).join('. ') + '.';
    const series = results.map(r => ({ name: r.name, points: distributionPoints(r.regrets, lo, hi) }));
    const plot = chart({ series, lo, hi, ymax: 1, percent: true, yLabel: 'Share of runs at or below each value',
      xLabel: 'Realized regret to the best fixed arm', alt: summary });
    return `<p>Arm 1 wins rounds 1–${firstPhase} and arm 2 wins rounds ${firstPhase + 1}–${horizon}. ${comparator} with total reward ${best}. Each run’s regret is ${best} minus the policy’s total reward. A policy that earns more has negative regret.</p>
      ${plot}${table(`Realized regret across ${fmt(repetitions)} runs`, ['Policy', 'Mean', '95th percentile', 'Maximum'],
        results.map(r => [r.name, fmt(r.mean), r.p95, Math.max(...r.regrets)]))}
      <p class="lab-run-description">The 95th percentile is observation ${Math.ceil(0.95 * repetitions)} in the sorted sample of ${repetitions} runs. A jump in the curve marks runs with the same regret.</p>
      <details class="lab-method"><summary>How the estimators differ</summary><div><p>Both policies start with equal weights and use the same learning rate η = √(2 log(K)/(nK)) = ${eta.toFixed(4)} for K = 2. Each round uses the same random draw for both policies. Across runs the draws change and the reward table stays fixed.</p>
      <p>For selected-arm probability p and observed loss ℓ = 1 − reward, Exp3 estimates the selected arm’s loss by ℓ/p. Exp3-IX uses ℓ/(p + η/2). Both assign zero estimated loss to the unselected arm and multiply the selected arm’s weight by exp(−η × estimated loss).</p></div></details>`;
  }

  function mount(root, id) {
    const form = root.querySelector('#cmp-form');
    const error = root.querySelector('#cmp-error');
    const status = root.querySelector('#cmp-status');
    const result = root.querySelector('#cmp-result');
    function update() {
      error.hidden = true;
      status.textContent = '';
      const values = {};
      for (const [key, name, min, max, , step = 1] of fields[id]) {
        const input = form.querySelector('#cmp-' + key);
        const value = input.value.trim() === '' ? NaN : Number(input.value);
        const lower = key === 'horizon' && id === 'moss' ? values.arms : min;
        if (!Number.isFinite(value) || value < lower || value > max || (step === 1 && !Number.isInteger(value)) ||
            (step !== 1 && Math.abs(value / step - Math.round(value / step)) > 1e-8)) {
          input.setAttribute('aria-invalid', 'true');
          error.hidden = false;
          error.textContent = `${name} must be ${step === 1 ? 'an integer' : 'a number in steps of ' + step} from ${lower} to ${max}.`;
          input.focus();
          return;
        }
        input.removeAttribute('aria-invalid');
        values[key] = value;
      }
      result.innerHTML = id === 'moss' ? mossResult(values) : adversarialResult(values);
      status.textContent = `Completed ${fmt(values.repetitions)} runs per policy with seed ${values.seed}.`;
    }
    form.addEventListener('submit', event => { event.preventDefault(); update(); });
    update();
  }

  const panel = id => ({ render: () => render(id), mount: root => mount(root, id) });
  window.BanditComparisons = Object.freeze({ moss: panel('moss'), adversarial: panel('adversarial') });
})();
