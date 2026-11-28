'use strict';

/* Calm animated pixel-art SVG atmosphere characters & props with randomized
 * color/shape variants. Includes ground characters (snowman, penguin, reindeer,
 * polar bear, snowplow, pine, igloo, aurora), smart window-edge props/walkers,
 * and an interactive flying Santa sleigh with smooth takeoff, approach, and landing. */

(function () {
  const SCARF_COLORS = [
    ['#FF5A5F', '#D9383E'],
    ['#3A86FF', '#225EC4'],
    ['#2EC4B6', '#1C8E84'],
    ['#FFB703', '#D48A00'],
    ['#9B5DE5', '#6E36B5'],
  ];

  const PLOW_BODIES = [
    ['#FB8500', '#FFB703', '#5CAEE8'],
    ['#E63946', '#FF6B6B', '#A7DBF7'],
    ['#F4A261', '#FFD166', '#457B9D'],
    ['#2A9D8F', '#56CFE1', '#264653'],
    ['#3A86FF', '#72EFDD', '#1D3557'],
  ];

  const DEER_COATS = [
    ['#C68B59', '#8C5A3C', '#E6B88A', '#FF5A5F'],
    ['#A47148', '#6F4526', '#D4A373', '#FF5A5F'],
    ['#D8A878', '#9C6B3F', '#F3D5B5', '#142D4C'],
    ['#8D5B4C', '#5C372C', '#C99E8D', '#FFB703'],
  ];

  const PINE_TONES = [
    ['#0F4C5C', '#1B6B7A'],
    ['#1B4332', '#2D6A4F'],
    ['#1D3557', '#457B9D'],
  ];

  const AURORA_PALETTES = [
    ['#34D399', '#5CAEE8', '#D7F0FD'],
    ['#A78BFA', '#38BDF8', '#D7F0FD'],
    ['#2EC4B6', '#72EFDD', '#A7DBF7'],
  ];

  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const lerp = (a, b, t) => a + (b - a) * clamp(t, 0, 1);

  function buildSnowmanSvg() {
    const [scarf, scarfDark] = pick(SCARF_COLORS);
    const hatKind = pick(['tophat', 'beanie', 'earmuffs']);
    let hatMarkup = '';
    if (hatKind === 'tophat') {
      hatMarkup = `
        <rect x="8" y="7" width="12" height="1" fill="#142D4C"/>
        <rect x="10" y="2" width="8" height="5" fill="#142D4C"/>
        <rect x="10" y="5" width="8" height="2" fill="${scarf}"/>
        <rect x="11" y="2" width="5" height="1" fill="#FFFFFF"/>`;
    } else if (hatKind === 'beanie') {
      hatMarkup = `
        <rect x="12" y="1" width="4" height="2" fill="#FFFFFF"/>
        <rect x="9" y="3" width="10" height="4" fill="${scarf}"/>
        <rect x="8" y="6" width="12" height="2" fill="${scarfDark}"/>
        <rect x="10" y="3" width="4" height="1" fill="#D7F0FD"/>`;
    } else {
      hatMarkup = `
        <rect x="9" y="5" width="10" height="2" fill="${scarfDark}"/>
        <rect x="7" y="8" width="2" height="5" fill="${scarf}"/>
        <rect x="19" y="8" width="2" height="5" fill="${scarf}"/>`;
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 32" shape-rendering="crispEdges">
  <style>
    @keyframes snowBob { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-0.8px); } }
    @keyframes armWaveL { 0%, 100% { transform: rotate(0deg); } 50% { transform: rotate(-8deg); } }
    @keyframes armWaveR { 0%, 100% { transform: rotate(0deg); } 50% { transform: rotate(8deg); } }
    @keyframes scarfFlutter { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-0.6px) translateX(0.6px); } }
    @keyframes eyeBlink { 0%, 92%, 100% { transform: scaleY(1); } 96% { transform: scaleY(0.1); } }
    .body { animation: snowBob 3.4s ease-in-out infinite; }
    .arm-l { transform-origin: 8px 18px; animation: armWaveL 3.2s ease-in-out infinite; }
    .arm-r { transform-origin: 20px 18px; animation: armWaveR 3.2s ease-in-out infinite; }
    .scarf { animation: scarfFlutter 2.2s ease-in-out infinite; }
    .eyes { transform-origin: 14px 11px; animation: eyeBlink 5.2s steps(1) infinite; }
  </style>
  <g class="body">
    <rect x="8" y="20" width="12" height="9" fill="#FFFFFF"/>
    <rect x="7" y="21" width="14" height="7" fill="#FFFFFF"/>
    <rect x="8" y="26" width="12" height="3" fill="#D7F0FD"/>
    <rect x="9" y="28" width="10" height="1" fill="#A7DBF7"/>
    <rect x="13" y="21" width="2" height="2" fill="#142D4C"/>
    <rect x="13" y="24" width="2" height="2" fill="#142D4C"/>
    <rect x="9" y="8" width="10" height="8" fill="#FFFFFF"/>
    <rect x="8" y="9" width="12" height="6" fill="#FFFFFF"/>
    <rect x="9" y="14" width="10" height="2" fill="#D7F0FD"/>
    ${hatMarkup}
    <g class="eyes">
      <rect x="11" y="10" width="2" height="2" fill="#0B1E36"/>
      <rect x="15" y="10" width="2" height="2" fill="#0B1E36"/>
    </g>
    <rect x="13" y="12" width="4" height="1" fill="#FB8500"/>
    <rect x="14" y="12" width="2" height="1" fill="#FFB703"/>
    <rect x="9" y="16" width="10" height="2" fill="${scarf}"/>
    <rect x="10" y="17" width="8" height="1" fill="${scarfDark}"/>
    <g class="scarf">
      <rect x="16" y="18" width="3" height="4" fill="${scarf}"/>
      <rect x="17" y="19" width="2" height="3" fill="${scarfDark}"/>
    </g>
    <g class="arm-l">
      <rect x="4" y="17" width="4" height="1" fill="#8C5A3C"/>
      <rect x="3" y="15" width="2" height="2" fill="#8C5A3C"/>
    </g>
    <g class="arm-r">
      <rect x="20" y="17" width="4" height="1" fill="#8C5A3C"/>
      <rect x="23" y="15" width="2" height="2" fill="#8C5A3C"/>
    </g>
  </g>
</svg>`;
  }

  function buildPenguinSvg() {
    const [scarf, scarfDark] = pick(SCARF_COLORS);
    const hasCap = Math.random() < 0.6;
    const capMarkup = hasCap
      ? `<rect x="7" y="2" width="10" height="2" fill="${scarf}"/><rect x="10" y="1" width="4" height="1" fill="#FFFFFF"/>`
      : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" shape-rendering="crispEdges">
  <style>
    @keyframes waddle { 0%, 100% { transform: rotate(-2.5deg); } 50% { transform: rotate(2.5deg); } }
    @keyframes flapL { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-1px); } }
    .peng { transform-origin: 12px 20px; animation: waddle 2.2s ease-in-out infinite; }
    .wing { animation: flapL 1.6s ease-in-out infinite; }
  </style>
  <g class="peng">
    <rect x="7" y="19" width="3" height="2" fill="#FB8500"/>
    <rect x="14" y="19" width="3" height="2" fill="#FB8500"/>
    <rect x="6" y="5" width="12" height="14" fill="#142D4C"/>
    <rect x="7" y="4" width="10" height="1" fill="#142D4C"/>
    ${capMarkup}
    <rect x="8" y="10" width="8" height="8" fill="#FFFFFF"/>
    <rect x="9" y="16" width="6" height="2" fill="#D7F0FD"/>
    <rect x="8" y="6" width="3" height="3" fill="#FFFFFF"/>
    <rect x="13" y="6" width="3" height="3" fill="#FFFFFF"/>
    <rect x="9" y="7" width="1" height="2" fill="#0B1E36"/>
    <rect x="14" y="7" width="1" height="2" fill="#0B1E36"/>
    <rect x="11" y="8" width="2" height="2" fill="#FFB703"/>
    <rect x="7" y="10" width="10" height="2" fill="${scarf}"/>
    <rect x="14" y="12" width="2" height="3" fill="${scarfDark}"/>
    <g class="wing">
      <rect x="4" y="11" width="2" height="5" fill="#142D4C"/>
      <rect x="18" y="11" width="2" height="5" fill="#142D4C"/>
    </g>
  </g>
</svg>`;
  }

  function buildReindeerSvg() {
    const [coat, coatDark, chest, nose] = pick(DEER_COATS);
    const [collar, bellDark] = pick(SCARF_COLORS);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" shape-rendering="crispEdges">
  <style>
    @keyframes deerBounce { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-0.7px); } }
    @keyframes legSwingA { 0%, 100% { transform: rotate(-9deg); } 50% { transform: rotate(9deg); } }
    @keyframes legSwingB { 0%, 100% { transform: rotate(9deg); } 50% { transform: rotate(-9deg); } }
    @keyframes noseGlow { 0%, 100% { fill: ${nose}; } 50% { fill: #FFFFFF; } }
    @keyframes breath { 0% { transform: translate(0, 0); opacity: 0.75; } 100% { transform: translate(-4px, -3px); opacity: 0; } }
    .deer-body { animation: deerBounce 1.1s ease-in-out infinite; }
    .leg-hip { transform-box: fill-box; transform-origin: center top; }
    .leg-a { animation: legSwingA 1.0s ease-in-out infinite; }
    .leg-b { animation: legSwingB 1.0s ease-in-out infinite; }
    .nose { animation: noseGlow 2.4s ease-in-out infinite; }
    .breath { animation: breath 2.8s ease-out infinite; }
  </style>
  <g class="deer-body">
    <g class="leg-hip leg-a">
      <rect x="10" y="22" width="2" height="7" fill="${coatDark}"/>
      <rect x="10" y="28" width="2" height="1" fill="#0B1E36"/>
    </g>
    <g class="leg-hip leg-a">
      <rect x="20" y="22" width="2" height="7" fill="${coatDark}"/>
      <rect x="20" y="28" width="2" height="1" fill="#0B1E36"/>
    </g>
    <g class="leg-hip leg-b">
      <rect x="13" y="22" width="2" height="7" fill="${coat}"/>
      <rect x="13" y="28" width="2" height="1" fill="#0B1E36"/>
    </g>
    <g class="leg-hip leg-b">
      <rect x="23" y="22" width="2" height="7" fill="${coat}"/>
      <rect x="23" y="28" width="2" height="1" fill="#0B1E36"/>
    </g>
    <rect x="24" y="16" width="2" height="2" fill="#FFFFFF"/>
    <rect x="10" y="16" width="14" height="7" fill="${coat}"/>
    <rect x="11" y="21" width="11" height="2" fill="${coatDark}"/>
    <rect x="9" y="11" width="5" height="7" fill="${coat}"/>
    <rect x="8" y="14" width="3" height="5" fill="${chest}"/>
    <rect x="9" y="15" width="5" height="2" fill="${collar}"/>
    <rect x="9" y="17" width="2" height="2" fill="${bellDark}"/>
    <rect x="5" y="8" width="8" height="6" fill="${coat}"/>
    <rect x="4" y="10" width="4" height="4" fill="${chest}"/>
    <rect x="12" y="7" width="2" height="2" fill="${coatDark}"/>
    <rect x="8" y="10" width="2" height="2" fill="#0B1E36"/>
    <rect x="3" y="11" width="2" height="2" class="nose" fill="${nose}"/>
    <rect x="9" y="4" width="1" height="4" fill="#D7F0FD"/>
    <rect x="7" y="3" width="2" height="2" fill="#FFFFFF"/>
    <rect x="10" y="5" width="2" height="1" fill="#A7DBF7"/>
    <rect x="12" y="3" width="1" height="4" fill="#D7F0FD"/>
    <rect x="13" y="2" width="2" height="2" fill="#FFFFFF"/>
  </g>
  <g class="breath">
    <rect x="1" y="11" width="2" height="1" fill="#D7F0FD"/>
    <rect x="0" y="10" width="1" height="1" fill="#FFFFFF"/>
  </g>
</svg>`;
  }

  function buildSnowplowSvg() {
    const [cab, roofAccent, bed] = pick(PLOW_BODIES);
    const beacon = pick(['#FFB703', '#72EFDD', '#FF5A5F']);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 28" shape-rendering="crispEdges">
  <style>
    @keyframes cabBounce { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-0.5px); } }
    @keyframes beaconBlink { 0%, 49% { fill: ${beacon}; } 50%, 100% { fill: #FFFFFF; } }
    @keyframes hubSpin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }
    @keyframes spray1 { 0% { transform: translate(0, 0); opacity: 0.9; } 100% { transform: translate(4px, -6px); opacity: 0; } }
    @keyframes spray2 { 0% { transform: translate(0, 0); opacity: 0.9; } 100% { transform: translate(6px, -4px); opacity: 0; } }
    .cab { animation: cabBounce 0.9s ease-in-out infinite; }
    .beacon { animation: beaconBlink 1.3s steps(1) infinite; }
    .hub { transform-box: fill-box; transform-origin: center; animation: hubSpin 1.1s linear infinite; }
    .sp1 { animation: spray1 1.4s ease-out infinite; }
    .sp2 { animation: spray2 1.4s ease-out infinite 0.7s; }
  </style>
  <g class="cab">
    <rect x="20" y="3" width="3" height="2" class="beacon" fill="${beacon}"/>
    <rect x="19" y="5" width="5" height="1" fill="#A7DBF7"/>
    <rect x="16" y="6" width="11" height="2" fill="#FFFFFF"/>
    <rect x="15" y="8" width="13" height="7" fill="${cab}"/>
    <rect x="16" y="8" width="11" height="1" fill="${roofAccent}"/>
    <rect x="21" y="9" width="5" height="4" fill="#D7F0FD"/>
    <rect x="22" y="10" width="2" height="2" fill="#FFFFFF"/>
    <rect x="28" y="11" width="7" height="4" fill="${cab}"/>
    <rect x="28" y="11" width="6" height="1" fill="${roofAccent}"/>
    <rect x="34" y="12" width="2" height="2" fill="#FFFFFF"/>
    <rect x="6" y="11" width="9" height="4" fill="${bed}"/>
    <rect x="7" y="9" width="7" height="2" fill="#FFFFFF"/>
    <rect x="8" y="8" width="5" height="1" fill="#D7F0FD"/>
    <rect x="6" y="15" width="29" height="4" fill="#142D4C"/>
    <rect x="7" y="16" width="27" height="1" fill="#A7DBF7"/>
    <rect x="34" y="16" width="3" height="2" fill="#A7DBF7"/>
    <rect x="36" y="11" width="2" height="11" fill="#D7F0FD"/>
    <rect x="37" y="10" width="2" height="13" fill="#FFFFFF"/>
    <rect x="35" y="21" width="4" height="2" fill="${bed}"/>
    <rect x="33" y="19" width="3" height="3" fill="#FFFFFF"/>
    <rect x="32" y="20" width="2" height="2" fill="#D7F0FD"/>
  </g>
  <g>
    <rect x="8" y="19" width="6" height="6" fill="#0B1E36"/>
    <rect x="9" y="20" width="4" height="4" fill="#142D4C"/>
    <rect x="10" y="21" width="2" height="2" class="hub" fill="#D7F0FD"/>
    <rect x="23" y="19" width="6" height="6" fill="#0B1E36"/>
    <rect x="24" y="20" width="4" height="4" fill="#142D4C"/>
    <rect x="25" y="21" width="2" height="2" class="hub" fill="#D7F0FD"/>
  </g>
  <g class="sp1">
    <rect x="36" y="8" width="2" height="2" fill="#FFFFFF"/>
    <rect x="34" y="7" width="1" height="1" fill="#D7F0FD"/>
  </g>
  <g class="sp2">
    <rect x="35" y="9" width="2" height="2" fill="#A7DBF7"/>
    <rect x="37" y="6" width="1" height="1" fill="#FFFFFF"/>
  </g>
</svg>`;
  }

  function buildPolarBearSvg() {
    const [scarf, scarfDark] = pick(SCARF_COLORS);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 28" shape-rendering="crispEdges">
  <style>
    @keyframes bearStepA { 0%, 100% { transform: rotate(-8deg); } 50% { transform: rotate(8deg); } }
    @keyframes bearStepB { 0%, 100% { transform: rotate(8deg); } 50% { transform: rotate(-8deg); } }
    @keyframes bearBob { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-0.7px); } }
    .b-hip { transform-box: fill-box; transform-origin: center top; }
    .bl-a { animation: bearStepA 1.3s ease-in-out infinite; }
    .bl-b { animation: bearStepB 1.3s ease-in-out infinite; }
    .bear-top { animation: bearBob 1.3s ease-in-out infinite; }
  </style>
  <g class="bear-top">
    <rect x="9" y="19" width="4" height="6" class="b-hip bl-b" fill="#A7DBF7"/>
    <rect x="21" y="19" width="4" height="6" class="b-hip bl-b" fill="#A7DBF7"/>
    <rect x="7" y="19" width="4" height="6" class="b-hip bl-a" fill="#FFFFFF"/>
    <rect x="19" y="19" width="4" height="6" class="b-hip bl-a" fill="#FFFFFF"/>
    <rect x="5" y="12" width="2" height="3" fill="#D7F0FD"/>
    <rect x="7" y="10" width="18" height="10" fill="#FFFFFF"/>
    <rect x="8" y="18" width="16" height="2" fill="#D7F0FD"/>
    <rect x="22" y="10" width="3" height="8" fill="${scarf}"/>
    <rect x="20" y="14" width="2" height="4" fill="${scarfDark}"/>
    <rect x="24" y="8" width="8" height="8" fill="#FFFFFF"/>
    <rect x="25" y="6" width="2" height="2" fill="#D7F0FD"/>
    <rect x="29" y="6" width="2" height="2" fill="#FFFFFF"/>
    <rect x="31" y="11" width="3" height="4" fill="#D7F0FD"/>
    <rect x="33" y="11" width="2" height="2" fill="#0B1E36"/>
    <rect x="28" y="10" width="2" height="2" fill="#0B1E36"/>
  </g>
</svg>`;
  }

  function buildOwlSvg() {
    const eye = pick(['#FFB703', '#5CAEE8', '#FB8500']);
    const chest = pick(['#D7F0FD', '#E8F4FC']);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" shape-rendering="crispEdges">
  <style>
    @keyframes owlBlink { 0%, 90%, 100% { transform: scaleY(1); } 95% { transform: scaleY(0.1); } }
    @keyframes owlBob { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-0.7px); } }
    .owl-eyes { transform-origin: 12px 9.5px; animation: owlBlink 4.6s steps(1) infinite; }
    .owl-b { animation: owlBob 3.0s ease-in-out infinite; }
  </style>
  <rect x="8" y="20" width="3" height="2" fill="#FFB703"/>
  <rect x="13" y="20" width="3" height="2" fill="#FFB703"/>
  <g class="owl-b">
    <rect x="6" y="4" width="2" height="2" fill="#D7F0FD"/>
    <rect x="16" y="4" width="2" height="2" fill="#D7F0FD"/>
    <rect x="6" y="6" width="12" height="14" fill="#FFFFFF"/>
    <rect x="5" y="10" width="14" height="8" fill="${chest}"/>
    <rect x="7" y="12" width="10" height="7" fill="#FFFFFF"/>
    <rect x="9" y="14" width="2" height="1" fill="#A7DBF7"/>
    <rect x="13" y="14" width="2" height="1" fill="#A7DBF7"/>
    <rect x="11" y="16" width="2" height="1" fill="#A7DBF7"/>
    <g class="owl-eyes">
      <rect x="7" y="8" width="4" height="3" fill="${eye}"/>
      <rect x="13" y="8" width="4" height="3" fill="${eye}"/>
      <rect x="8" y="9" width="2" height="2" fill="#0B1E36"/>
      <rect x="14" y="9" width="2" height="2" fill="#0B1E36"/>
    </g>
    <rect x="11" y="10" width="2" height="2" fill="#FB8500"/>
  </g>
</svg>`;
  }

  function buildPineTreeSvg() {
    const [dark, mid] = pick(PINE_TONES);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 36" shape-rendering="crispEdges">
  <style>
    @keyframes treeSway { 0%, 100% { transform: rotate(-0.8deg); } 50% { transform: rotate(1.2deg); } }
    @keyframes glint { 0%, 100% { opacity: 0.3; } 50% { opacity: 1; } }
    .tree { transform-origin: 14px 33px; animation: treeSway 4.2s ease-in-out infinite; }
    .gl1 { animation: glint 2.4s ease-in-out infinite; }
    .gl2 { animation: glint 2.4s ease-in-out infinite 1.2s; }
  </style>
  <rect x="12" y="28" width="4" height="6" fill="#8C5A3C"/>
  <rect x="12" y="28" width="2" height="6" fill="#6D422A"/>
  <g class="tree">
    <rect x="4" y="23" width="20" height="5" fill="${dark}"/>
    <rect x="6" y="20" width="16" height="3" fill="${mid}"/>
    <rect x="5" y="23" width="18" height="2" fill="#D7F0FD"/>
    <rect x="6" y="21" width="16" height="2" fill="#FFFFFF"/>
    <rect x="6" y="15" width="16" height="5" fill="${dark}"/>
    <rect x="8" y="12" width="12" height="3" fill="${mid}"/>
    <rect x="7" y="14" width="14" height="2" fill="#D7F0FD"/>
    <rect x="8" y="12" width="12" height="2" fill="#FFFFFF"/>
    <rect x="9" y="7" width="10" height="5" fill="${mid}"/>
    <rect x="11" y="4" width="6" height="3" fill="${mid}"/>
    <rect x="13" y="2" width="2" height="2" fill="#FFFFFF"/>
    <rect x="10" y="6" width="8" height="2" fill="#FFFFFF"/>
    <rect x="12" y="4" width="4" height="2" fill="#FFFFFF"/>
    <rect x="8" y="22" width="1" height="1" fill="#A7DBF7" class="gl1"/>
    <rect x="18" y="13" width="1" height="1" fill="#FFFFFF" class="gl2"/>
    <rect x="13" y="8" width="1" height="1" fill="#D7F0FD" class="gl1"/>
  </g>
</svg>`;
  }

  function buildIglooSvg() {
    const [glowA, glowB] = pick([
      ['#FFB703', '#FB8500'],
      ['#FF7B54', '#E63946'],
      ['#72EFDD', '#48BFE3'],
    ]);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 28" shape-rendering="crispEdges">
  <style>
    @keyframes lantern { 0%, 100% { fill: ${glowA}; } 50% { fill: ${glowB}; } }
    @keyframes steam1 { 0% { transform: translateY(0); opacity: 0.8; } 100% { transform: translateY(-5px); opacity: 0; } }
    @keyframes steam2 { 0% { transform: translateY(0); opacity: 0.7; } 100% { transform: translateY(-6px); opacity: 0; } }
    .glow { animation: lantern 2.2s ease-in-out infinite; }
    .stm1 { animation: steam1 2.8s ease-out infinite; }
    .stm2 { animation: steam2 2.8s ease-out infinite 1.4s; }
  </style>
  <rect x="5" y="15" width="26" height="10" fill="#D7F0FD"/>
  <rect x="6" y="11" width="24" height="4" fill="#FFFFFF"/>
  <rect x="9" y="8" width="18" height="3" fill="#FFFFFF"/>
  <rect x="13" y="6" width="10" height="2" fill="#FFFFFF"/>
  <rect x="5" y="19" width="26" height="1" fill="#A7DBF7"/>
  <rect x="5" y="23" width="26" height="2" fill="#A7DBF7"/>
  <rect x="10" y="11" width="1" height="4" fill="#A7DBF7"/>
  <rect x="25" y="11" width="1" height="4" fill="#A7DBF7"/>
  <rect x="14" y="15" width="1" height="4" fill="#A7DBF7"/>
  <rect x="21" y="15" width="1" height="4" fill="#A7DBF7"/>
  <rect x="13" y="16" width="10" height="9" fill="#FFFFFF"/>
  <rect x="14" y="15" width="8" height="1" fill="#FFFFFF"/>
  <rect x="15" y="18" width="6" height="7" class="glow" fill="${glowA}"/>
  <rect x="16" y="17" width="4" height="1" class="glow" fill="${glowA}"/>
  <rect x="17" y="20" width="2" height="5" fill="#FFF3B0"/>
  <rect x="17" y="5" width="2" height="1" fill="#A7DBF7"/>
  <g class="stm1"><rect x="17" y="3" width="2" height="1" fill="#D7F0FD"/></g>
  <g class="stm2"><rect x="18" y="2" width="1" height="1" fill="#FFFFFF"/></g>
</svg>`;
  }

  function buildCannonSvg() {
    const [accent] = pick(SCARF_COLORS);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28" shape-rendering="crispEdges">
  <style>
    @keyframes recoil { 0%, 75%, 100% { transform: translateX(0); } 84% { transform: translateX(-2px); } }
    .barrel { animation: recoil 2.6s steps(2) infinite; }
  </style>
  <rect x="7" y="19" width="10" height="5" fill="#142D4C"/>
  <rect x="5" y="23" width="14" height="2" fill="${accent}"/>
  <g class="barrel">
    <rect x="6" y="11" width="12" height="6" fill="#5CAEE8"/>
    <rect x="7" y="10" width="10" height="2" fill="#D7F0FD"/>
    <rect x="17" y="10" width="3" height="8" fill="#FFFFFF"/>
    <rect x="8" y="13" width="6" height="2" fill="#142D4C"/>
  </g>
</svg>`;
  }

  function buildAuroraSvg() {
    const [c1, c2, c3] = pick(AURORA_PALETTES);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 20" shape-rendering="crispEdges">
  <style>
    @keyframes aur1 { 0%, 100% { transform: translateY(0); opacity: 0.7; } 50% { transform: translateY(-2px); opacity: 0.35; } }
    @keyframes aur2 { 0%, 100% { transform: translateY(-2px); opacity: 0.4; } 50% { transform: translateY(1px); opacity: 0.75; } }
    .a1 { animation: aur1 4.2s ease-in-out infinite; }
    .a2 { animation: aur2 4.2s ease-in-out infinite; }
  </style>
  <g class="a1">
    <rect x="4" y="6" width="4" height="10" fill="${c1}" opacity="0.5"/>
    <rect x="8" y="4" width="6" height="12" fill="${c2}" opacity="0.6"/>
    <rect x="14" y="5" width="4" height="9" fill="${c3}" opacity="0.5"/>
    <rect x="28" y="4" width="6" height="11" fill="${c1}" opacity="0.55"/>
    <rect x="34" y="6" width="5" height="9" fill="${c2}" opacity="0.5"/>
  </g>
  <g class="a2">
    <rect x="18" y="3" width="6" height="13" fill="${c1}" opacity="0.55"/>
    <rect x="24" y="5" width="4" height="11" fill="${c2}" opacity="0.65"/>
    <rect x="39" y="5" width="5" height="10" fill="${c2}" opacity="0.55"/>
  </g>
</svg>`;
  }

  function buildSleighSvg() {
    const [gift1, gift1Ribbon] = pick([
      ['#0F4C5C', '#FFB703'],
      ['#2EC4B6', '#FF5A5F'],
      ['#9B5DE5', '#FFD166'],
    ]);
    const [gift2] = pick(SCARF_COLORS);
    const [coat, coatDark, chest, nose] = pick(DEER_COATS);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 76 30" shape-rendering="crispEdges">
  <style>
    @keyframes sleighBob { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-0.7px); } }
    @keyframes flyFloat { 0%, 100% { transform: translateY(0) rotate(-0.8deg); } 50% { transform: translateY(-1.8px) rotate(1.0deg); } }
    @keyframes deerLeapA { 0%, 100% { transform: translateY(0) rotate(-2.5deg); } 50% { transform: translateY(-2.0px) rotate(2deg); } }
    @keyframes deerLeapB { 0%, 100% { transform: translateY(-1.8px) rotate(2deg); } 50% { transform: translateY(0.2px) rotate(-2.5deg); } }
    @keyframes sWalkA { 0%, 100% { transform: rotate(-9deg); } 50% { transform: rotate(9deg); } }
    @keyframes sWalkB { 0%, 100% { transform: rotate(9deg); } 50% { transform: rotate(-9deg); } }
    @keyframes flyGallopA { 0%, 100% { transform: rotate(15deg); } 50% { transform: rotate(-16deg); } }
    @keyframes flyGallopB { 0%, 100% { transform: rotate(-16deg); } 50% { transform: rotate(15deg); } }
    @keyframes sNose { 0%, 100% { fill: #FF5A5F; } 50% { fill: #FFFFFF; } }
    @keyframes sBreath { 0% { transform: translate(0, 0); opacity: 0.75; } 100% { transform: translate(3px, -2px); opacity: 0; } }
    @keyframes magicDust { 0% { transform: translate(0, 0); opacity: 0.95; } 100% { transform: translate(-7px, 2px); opacity: 0; } }
    .sleigh-grp, .deer1-grp, .deer2-grp { transition: transform 0.3s ease; }
    .sleigh-grp { animation: sleighBob 1.3s ease-in-out infinite; }
    /* Every leg pair pivots around its own hip joint (center top) so legs stay attached! */
    .hip { transform-box: fill-box; transform-origin: center top; }
    .sl-a { animation: sWalkA 0.8s ease-in-out infinite; }
    .sl-b { animation: sWalkB 0.8s ease-in-out infinite; }
    .snose { animation: sNose 2.0s ease-in-out infinite; }
    .sbreath { animation: sBreath 2.4s ease-out infinite; }
    .magic-trail { opacity: 0; transition: opacity 0.35s ease; }

    /* Enhanced flying animations when airborne */
    .flying .sleigh-grp { transform-box: fill-box; transform-origin: center; animation: flyFloat 1.2s ease-in-out infinite; }
    .flying .deer1-grp { transform-box: fill-box; transform-origin: center; animation: deerLeapA 0.95s ease-in-out infinite; }
    .flying .deer2-grp { transform-box: fill-box; transform-origin: center; animation: deerLeapB 0.95s ease-in-out infinite; }
    .flying .sl-a { animation: flyGallopA 0.6s ease-in-out infinite; }
    .flying .sl-b { animation: flyGallopB 0.6s ease-in-out infinite; }
    .flying .magic-trail { opacity: 1; }
    .flying .md1 { animation: magicDust 0.8s ease-out infinite; }
    .flying .md2 { animation: magicDust 0.8s ease-out infinite 0.27s; }
    .flying .md3 { animation: magicDust 0.8s ease-out infinite 0.54s; }
  </style>

  <!-- Magic Stardust Trail (visible while flying) -->
  <g class="magic-trail">
    <g class="md1">
      <rect x="3" y="25" width="2" height="2" fill="#FFD166"/>
      <rect x="1" y="22" width="1" height="1" fill="#FFFFFF"/>
    </g>
    <g class="md2">
      <rect x="11" y="26" width="2" height="1" fill="#72EFDD"/>
      <rect x="5" y="24" width="1" height="1" fill="#FFD166"/>
    </g>
    <g class="md3">
      <rect x="20" y="26" width="2" height="1" fill="#FFFFFF"/>
      <rect x="16" y="25" width="1" height="1" fill="#FFD166"/>
    </g>
  </g>

  <!-- Sleigh & Santa -->
  <g class="sleigh-grp">
    <rect x="6" y="25" width="23" height="2" fill="#FFB703"/>
    <rect x="27" y="23" width="2" height="3" fill="#FFB703"/>
    <rect x="28" y="24" width="2" height="2" fill="#FB8500"/>
    <rect x="10" y="22" width="2" height="3" fill="#D9383E"/>
    <rect x="22" y="22" width="2" height="3" fill="#D9383E"/>
    <rect x="6" y="21" width="21" height="1" fill="#FFB703"/>
    <rect x="6" y="15" width="23" height="6" fill="#FF5A5F"/>
    <rect x="7" y="19" width="19" height="2" fill="#D9383E"/>
    <rect x="5" y="13" width="4" height="5" fill="#D9383E"/>
    <rect x="6" y="15" width="21" height="1" fill="#FFB703"/>
    <rect x="9" y="10" width="7" height="5" fill="${gift1}"/>
    <rect x="12" y="10" width="2" height="5" fill="${gift1Ribbon}"/>
    <rect x="10" y="9" width="5" height="1" fill="#D7F0FD"/>
    <rect x="14" y="12" width="4" height="3" fill="${gift2}"/>
    <rect x="19" y="12" width="5" height="3" fill="#FF5A5F"/>
    <rect x="19" y="8" width="5" height="4" fill="#FFD6BA"/>
    <rect x="23" y="9" width="1" height="1" fill="#0B1E36"/>
    <rect x="21" y="10" width="3" height="3" fill="#FFFFFF"/>
    <rect x="19" y="7" width="6" height="2" fill="#FF5A5F"/>
    <rect x="25" y="14" width="3" height="1" fill="#D7F0FD"/>
    <rect x="27" y="14" width="13" height="1" fill="#FFB703"/>
    <rect x="49" y="16" width="7" height="1" fill="#FFB703"/>
  </g>

  <!-- Rear Reindeer (legs start at y=20 so they always stay joined to belly at y=21) -->
  <g class="deer1-grp">
    <g class="hip sl-a">
      <rect x="37" y="20" width="2" height="6" fill="${coatDark}"/>
      <rect x="37" y="25" width="2" height="1" fill="#0B1E36"/>
    </g>
    <g class="hip sl-a">
      <rect x="45" y="20" width="2" height="6" fill="${coatDark}"/>
      <rect x="45" y="25" width="2" height="1" fill="#0B1E36"/>
    </g>
    <g class="hip sl-b">
      <rect x="39" y="20" width="2" height="6" fill="${coat}"/>
      <rect x="39" y="25" width="2" height="1" fill="#0B1E36"/>
    </g>
    <g class="hip sl-b">
      <rect x="47" y="20" width="2" height="6" fill="${coat}"/>
      <rect x="47" y="25" width="2" height="1" fill="#0B1E36"/>
    </g>
    <rect x="37" y="15" width="12" height="6" fill="${coat}"/>
    <rect x="38" y="19" width="10" height="2" fill="${coatDark}"/>
    <rect x="41" y="15" width="2" height="5" fill="#FF5A5F"/>
    <rect x="41" y="17" width="2" height="1" fill="#FFB703"/>
    <rect x="45" y="10" width="4" height="6" fill="${coat}"/>
    <rect x="46" y="8" width="6" height="5" fill="${coat}"/>
    <rect x="49" y="10" width="4" height="3" fill="${chest}"/>
    <rect x="50" y="9" width="1" height="2" fill="#0B1E36"/>
    <rect x="52" y="10" width="1" height="2" fill="#0B1E36"/>
    <rect x="47" y="5" width="1" height="3" fill="#D7F0FD"/>
    <rect x="49" y="5" width="1" height="3" fill="#A7DBF7"/>
  </g>

  <!-- Lead Reindeer -->
  <g class="deer2-grp">
    <g class="hip sl-b">
      <rect x="56" y="20" width="2" height="6" fill="${coatDark}"/>
      <rect x="56" y="25" width="2" height="1" fill="#0B1E36"/>
    </g>
    <g class="hip sl-b">
      <rect x="64" y="20" width="2" height="6" fill="${coatDark}"/>
      <rect x="64" y="25" width="2" height="1" fill="#0B1E36"/>
    </g>
    <g class="hip sl-a">
      <rect x="58" y="20" width="2" height="6" fill="${coat}"/>
      <rect x="58" y="25" width="2" height="1" fill="#0B1E36"/>
    </g>
    <g class="hip sl-a">
      <rect x="66" y="20" width="2" height="6" fill="${coat}"/>
      <rect x="66" y="25" width="2" height="1" fill="#0B1E36"/>
    </g>
    <rect x="56" y="15" width="12" height="6" fill="${coat}"/>
    <rect x="57" y="19" width="10" height="2" fill="${coatDark}"/>
    <rect x="64" y="10" width="4" height="6" fill="${coat}"/>
    <rect x="64" y="13" width="2" height="2" fill="#FF5A5F"/>
    <rect x="66" y="15" width="2" height="1" fill="#FFB703"/>
    <rect x="65" y="7" width="6" height="5" fill="${coat}"/>
    <rect x="68" y="9" width="4" height="3" fill="${chest}"/>
    <rect x="69" y="8" width="1" height="2" fill="#0B1E36"/>
    <rect x="71" y="9" width="2" height="2" class="snose" fill="${nose}"/>
    <rect x="66" y="4" width="1" height="3" fill="#D7F0FD"/>
    <rect x="68" y="4" width="1" height="3" fill="#A7DBF7"/>
    <g class="sbreath">
      <rect x="73" y="8" width="2" height="1" fill="#D7F0FD"/>
    </g>
  </g>
</svg>`;
  }

  const BUILDERS = {
    snowman: buildSnowmanSvg,
    penguin: buildPenguinSvg,
    reindeer: buildReindeerSvg,
    snowplow: buildSnowplowSvg,
    polarbear: buildPolarBearSvg,
    owl: buildOwlSvg,
    pinetree: buildPineTreeSvg,
    igloo: buildIglooSvg,
    cannon: buildCannonSvg,
    aurora: buildAuroraSvg,
    sleigh: buildSleighSvg,
  };

  const container = document.getElementById('atmosphere');
  if (!container) return;

  function makeSprite(kind, w, h) {
    const el = document.createElement('div');
    el.className = 'atmos-sprite';
    el.style.width = `${w}px`;
    el.style.height = `${h}px`;
    el.innerHTML = BUILDERS[kind]();
    container.appendChild(el);
    return { el, w, h, kind };
  }

  function reroll(sprite) {
    sprite.el.innerHTML = BUILDERS[sprite.kind]();
  }

  // Ground layer sprites
  const aurora = makeSprite('aurora', 360, 120);
  const pine = makeSprite('pinetree', 48, 62);
  const igloo = makeSprite('igloo', 68, 52);
  const snowman = makeSprite('snowman', 52, 60);
  const penguin = makeSprite('penguin', 44, 44);
  const reindeer = makeSprite('reindeer', 60, 60);
  const polarbear = makeSprite('polarbear', 68, 52);
  const snowplow = makeSprite('snowplow', 86, 60);

  // Smart window-ledge props & falling ledge walker
  const winOwl = makeSprite('owl', 32, 32);
  const winCannon = makeSprite('cannon', 36, 36);
  const winWalker = makeSprite(pick(['penguin', 'polarbear']), 36, 34);
  const santaSleigh = makeSprite('sleigh', 156, 62);

  let plowActive = false;
  let plowShaveRatio = 0;
  let plowX = -140;
  let plowWait = 8;
  let plowAngle = 0;

  let deerActive = false;
  let deerX = -100;
  let deerWait = 16;
  let deerAngle = 0;

  let bearActive = false;
  let bearX = -120;
  let bearWait = 22;
  let bearAngle = 0;

  // Window-ledge walker state
  let walkerState = 'idle'; // 'idle' | 'walking' | 'falling' | 'grounded'
  let walkerLedgeId = null;
  let walkerX = 0;
  let walkerY = 0;
  let walkerVx = 0;
  let walkerVy = 0;
  let walkerRot = 0;
  let walkerDir = 1;
  let walkerWait = 6;
  let walkerGroundTimer = 0;

  // Window-ledge static prop state
  let owlLedgeId = null;
  let cannonLedgeId = null;
  let cannonTimer = 0;

  // Interactive Flying Santa Sleigh state (continuous vx/vy for silky-smooth transitions)
  // 'idle' | 'flying_in' | 'walking_window' | 'flying_to_ground' | 'walking_ground' | 'takeoff'
  let sleighState = 'idle';
  let sleighWait = 9;
  let sleighX = -180;
  let sleighY = 120;
  let sleighVx = 0;
  let sleighVy = 0;
  let sleighDir = 1;
  let sleighAngle = 0;
  let sleighAge = 0;
  let sleighLedgeId = null;
  let sleighWalkTimer = 0;

  function sampleSlope(x, width, W, H, surfaceAtX) {
    const x1 = clamp(x + width * 0.2, 0, W - 1);
    const x2 = clamp(x + width * 0.8, 0, W - 1);
    const d1 = surfaceAtX(x1);
    const d2 = surfaceAtX(x2);
    const midD = (d1 + d2) * 0.5;
    const span = Math.max(8, x2 - x1);
    const angle = clamp(Math.atan2((H - d2) - (H - d1), span), -0.42, 0.42);
    return { midD, angle };
  }

  function rollShaveRatio(needPlow) {
    const r = Math.random();
    if (needPlow) {
      if (r < 0.3) return 0;
      if (r < 0.75) return 0.08 + Math.random() * 0.14;
      return 0.22 + Math.random() * 0.16;
    }
    return r < 0.72 ? 0 : 0.05 + Math.random() * 0.1;
  }

  function pickUncoveredSpot(ledge, margin) {
    if (!ledge || !ledge.uncoveredRanges || !ledge.uncoveredRanges.length) return null;
    for (const r of ledge.uncoveredRanges) {
      if (r.x2 - r.x1 >= margin * 2) return r;
    }
    return null;
  }

  function update(opts) {
    const {
      dt,
      W,
      H,
      enabled,
      speed,
      frostLevel,
      needPlow,
      surfaceAtX,
      onPlowPass,
      ledgesList,
      onCannonShot,
      onWalkerLand,
      onSleighTrail,
      onSleighEvent,
    } = opts;

    if (!enabled) {
      container.style.display = 'none';
      return;
    }
    container.style.display = 'block';
    const spd = clamp(speed || 0.55, 0.2, 2.0);

    // Aurora gently appears at the top during prolonged stillness/frost
    if (frostLevel > 0.2) {
      aurora.el.style.opacity = String(Math.min(0.65, (frostLevel - 0.2) * 0.75));
      aurora.el.style.transform = `translate3d(${Math.round(W * 0.5 - aurora.w * 0.5)}px, 14px, 0)`;
    } else {
      aurora.el.style.opacity = '0';
    }

    // Ground companions & scenery
    const manX = Math.max(44, Math.min(W * 0.075, 115));
    const manSlope = sampleSlope(manX, snowman.w, W, H, surfaceAtX);
    if (manSlope.midD > 14) {
      snowman.el.style.opacity = '0.94';
      snowman.el.style.transform = `translate3d(${manX}px, ${H - manSlope.midD - snowman.h + 8}px, 0) rotate(${(manSlope.angle * 0.35).toFixed(3)}rad)`;
    } else {
      snowman.el.style.opacity = '0';
    }

    const pineX = manX + 64;
    const pineSlope = sampleSlope(pineX, pine.w, W, H, surfaceAtX);
    if (pineSlope.midD > 22) {
      pine.el.style.opacity = '0.92';
      pine.el.style.transform = `translate3d(${pineX}px, ${H - pineSlope.midD - pine.h + 8}px, 0) rotate(${(pineSlope.angle * 0.2).toFixed(3)}rad)`;
    } else {
      pine.el.style.opacity = '0';
    }

    const pengX = Math.max(W - 140, W * 0.89);
    const pengSlope = sampleSlope(pengX, penguin.w, W, H, surfaceAtX);
    if (pengSlope.midD > 14) {
      penguin.el.style.opacity = '0.94';
      penguin.el.style.transform = `translate3d(${pengX}px, ${H - pengSlope.midD - penguin.h + 7}px, 0) rotate(${(pengSlope.angle * 0.35).toFixed(3)}rad)`;
    } else {
      penguin.el.style.opacity = '0';
    }

    const iglooX = pengX - 84;
    const iglooSlope = sampleSlope(iglooX, igloo.w, W, H, surfaceAtX);
    if (iglooSlope.midD > 26) {
      igloo.el.style.opacity = '0.92';
      igloo.el.style.transform = `translate3d(${iglooX}px, ${H - iglooSlope.midD - igloo.h + 8}px, 0) rotate(${(iglooSlope.angle * 0.2).toFixed(3)}rad)`;
    } else {
      igloo.el.style.opacity = '0';
    }

    // Snowplow: climbs hills with gentle randomized snow trimming
    if (!plowActive) {
      snowplow.el.style.opacity = '0';
      if (needPlow) plowWait = Math.min(plowWait, 2.0);
      plowWait -= dt * spd;
      if (plowWait <= 0) {
        reroll(snowplow);
        plowActive = true;
        plowShaveRatio = rollShaveRatio(needPlow);
        plowX = -snowplow.w - 20;
        plowAngle = 0;
      }
    } else {
      const plowSpeed = (plowShaveRatio > 0.15 ? 64 : 52) * spd;
      plowX += plowSpeed * dt;
      const slope = sampleSlope(plowX, snowplow.w, W, H, surfaceAtX);
      plowAngle = lerp(plowAngle, slope.angle, dt * 6);
      const bladeX = plowX + snowplow.w * 0.92;
      snowplow.el.style.opacity = '0.96';
      snowplow.el.style.transform = `translate3d(${plowX}px, ${H - slope.midD - snowplow.h + 8}px, 0) rotate(${plowAngle.toFixed(3)}rad)`;
      if (onPlowPass && slope.midD > 12) {
        onPlowPass(bladeX, H - slope.midD, plowShaveRatio);
      }
      if (plowX > W + 40) {
        plowActive = false;
        plowWait = needPlow ? 6 + Math.random() * 6 : 30 + Math.random() * 20;
      }
    }

    // Reindeer: trots right-to-left over hills
    if (!deerActive) {
      reindeer.el.style.opacity = '0';
      deerWait -= dt * spd;
      if (deerWait <= 0) {
        reroll(reindeer);
        deerActive = true;
        deerX = W + 24;
        deerAngle = 0;
      }
    } else {
      deerX -= 62 * spd * dt;
      const slope = sampleSlope(deerX, reindeer.w, W, H, surfaceAtX);
      deerAngle = lerp(deerAngle, slope.angle * 0.7, dt * 6);
      reindeer.el.style.opacity = '0.95';
      reindeer.el.style.transform = `translate3d(${deerX}px, ${H - slope.midD - reindeer.h + 8}px, 0) rotate(${deerAngle.toFixed(3)}rad)`;
      if (deerX < -reindeer.w - 40) {
        deerActive = false;
        deerWait = 26 + Math.random() * 22;
      }
    }

    // Polar bear: strolls left-to-right over hills
    if (!bearActive) {
      polarbear.el.style.opacity = '0';
      bearWait -= dt * spd;
      if (bearWait <= 0) {
        reroll(polarbear);
        bearActive = true;
        bearX = -polarbear.w - 20;
        bearAngle = 0;
      }
    } else {
      bearX += 42 * spd * dt;
      const slope = sampleSlope(bearX, polarbear.w, W, H, surfaceAtX);
      bearAngle = lerp(bearAngle, slope.angle * 0.65, dt * 6);
      polarbear.el.style.opacity = '0.95';
      polarbear.el.style.transform = `translate3d(${bearX}px, ${H - slope.midD - polarbear.h + 8}px, 0) rotate(${bearAngle.toFixed(3)}rad)`;
      if (bearX > W + 40) {
        bearActive = false;
        bearWait = 32 + Math.random() * 24;
      }
    }

    // Smart Window-Ledge Props: Owl & Snow Cannon on uncovered window edges
    const ledges = Array.isArray(ledgesList) ? ledgesList : [];
    const byId = new Map(ledges.map((l) => [l.id, l]));

    let owlLedge = owlLedgeId ? byId.get(owlLedgeId) : null;
    if (!owlLedge || !pickUncoveredSpot(owlLedge, 28)) {
      owlLedge = ledges.find((l) => l.stillSec > 6 && pickUncoveredSpot(l, 28)) || null;
      if (owlLedge) {
        owlLedgeId = owlLedge.id;
        reroll(winOwl);
      } else {
        owlLedgeId = null;
      }
    }
    const owlSpot = owlLedge ? pickUncoveredSpot(owlLedge, 28) : null;
    if (owlLedge && owlSpot) {
      const ox = owlSpot.x1 + Math.min(36, (owlSpot.x2 - owlSpot.x1) * 0.25);
      const oy = owlLedge.y - winOwl.h + 4;
      winOwl.el.style.opacity = '0.95';
      winOwl.el.style.transform = `translate3d(${ox}px, ${oy}px, 0)`;
    } else {
      winOwl.el.style.opacity = '0';
    }

    let canLedge = cannonLedgeId ? byId.get(cannonLedgeId) : null;
    if (!canLedge || !pickUncoveredSpot(canLedge, 36)) {
      canLedge = ledges.find((l) => l.id !== owlLedgeId && l.stillSec > 10 && pickUncoveredSpot(l, 36)) || null;
      if (canLedge) {
        cannonLedgeId = canLedge.id;
        reroll(winCannon);
      } else {
        cannonLedgeId = null;
      }
    }
    const canSpot = canLedge ? pickUncoveredSpot(canLedge, 36) : null;
    if (canLedge && canSpot) {
      const cx = canSpot.x2 - Math.min(48, (canSpot.x2 - canSpot.x1) * 0.25) - winCannon.w;
      const cy = canLedge.y - winCannon.h + 5;
      winCannon.el.style.opacity = '0.92';
      winCannon.el.style.transform = `translate3d(${cx}px, ${cy}px, 0)`;
      cannonTimer += dt * spd;
      if (cannonTimer >= 2.6) {
        cannonTimer = 0;
        if (onCannonShot) onCannonShot(cx + winCannon.w * 0.85, cy + winCannon.h * 0.45);
      }
    } else {
      winCannon.el.style.opacity = '0';
    }

    // Window-Edge Walker: walks along a window top and falls off the edge smoothly
    if (walkerState === 'idle') {
      winWalker.el.style.opacity = '0';
      walkerWait -= dt * spd;
      if (walkerWait <= 0 && ledges.length) {
        const candidate = ledges[Math.floor(Math.random() * ledges.length)];
        const spot = pickUncoveredSpot(candidate, 45);
        if (spot) {
          winWalker.kind = pick(['penguin', 'polarbear']);
          reroll(winWalker);
          walkerLedgeId = candidate.id;
          walkerDir = Math.random() < 0.5 ? 1 : -1;
          walkerX = walkerDir === 1 ? spot.x1 + 8 : spot.x2 - winWalker.w - 8;
          walkerY = candidate.y - winWalker.h + 5;
          walkerVx = walkerDir * 38 * spd;
          walkerVy = 0;
          walkerRot = 0;
          walkerState = 'walking';
        } else {
          walkerWait = 4;
        }
      }
    } else if (walkerState === 'walking') {
      const ledge = byId.get(walkerLedgeId);
      walkerX += walkerVx * dt;
      walkerRot = lerp(walkerRot, 0, dt * 10);
      if (!ledge) {
        walkerState = 'falling';
        walkerVy = 20;
      } else {
        const targetY = ledge.y - winWalker.h + 5;
        walkerY = lerp(walkerY, targetY, dt * 14);
        const center = walkerX + winWalker.w * 0.5;
        if (center < ledge.x1 || center > ledge.x2) {
          walkerState = 'falling';
          walkerVy = -35;
        }
      }
      winWalker.el.style.opacity = '0.96';
      const flip = walkerDir < 0 ? ' scaleX(-1)' : '';
      winWalker.el.style.transform = `translate3d(${walkerX}px, ${walkerY}px, 0) rotate(${walkerRot.toFixed(3)}rad)${flip}`;
    } else if (walkerState === 'falling') {
      walkerVy += 520 * dt;
      walkerX += walkerVx * 0.65 * dt;
      walkerY += walkerVy * dt;
      walkerRot += walkerDir * 1.6 * dt;

      const center = walkerX + winWalker.w * 0.5;
      const feetY = walkerY + winWalker.h - 5;
      let landedLedge = null;
      if (walkerVy > 0) {
        for (const l of ledges) {
          if (l.id === walkerLedgeId) continue;
          if (center >= l.x1 + 10 && center <= l.x2 - 10 && Math.abs(feetY - l.y) < 12) {
            landedLedge = l;
            break;
          }
        }
      }

      if (landedLedge) {
        walkerLedgeId = landedLedge.id;
        walkerVy = 0;
        walkerState = 'walking';
        if (onWalkerLand) onWalkerLand(center, landedLedge.y);
      } else {
        const groundY = H - surfaceAtX(clamp(center, 0, W - 1));
        if (feetY >= groundY || walkerY > H) {
          walkerY = groundY - winWalker.h + 6;
          walkerVy = 0;
          walkerState = 'grounded';
          walkerGroundTimer = 3.5;
          if (onWalkerLand) onWalkerLand(center, groundY);
        }
      }

      winWalker.el.style.opacity = '0.96';
      const flip = walkerDir < 0 ? ' scaleX(-1)' : '';
      winWalker.el.style.transform = `translate3d(${walkerX}px, ${walkerY}px, 0) rotate(${walkerRot.toFixed(3)}rad)${flip}`;
    } else if (walkerState === 'grounded') {
      walkerGroundTimer -= dt;
      walkerRot = lerp(walkerRot, 0, dt * 10);
      const center = clamp(walkerX + winWalker.w * 0.5, 0, W - 1);
      const d = surfaceAtX(center);
      walkerY = lerp(walkerY, H - d - winWalker.h + 6, dt * 12);
      winWalker.el.style.opacity = walkerGroundTimer < 1 ? String(Math.max(0, walkerGroundTimer)) : '0.95';
      const flip = walkerDir < 0 ? ' scaleX(-1)' : '';
      winWalker.el.style.transform = `translate3d(${walkerX}px, ${walkerY}px, 0) rotate(${walkerRot.toFixed(3)}rad)${flip}`;
      if (walkerGroundTimer <= 0) {
        walkerState = 'idle';
        walkerWait = 12 + Math.random() * 14;
      }
    }

    // Interactive Flying Santa Sleigh with smooth velocity-steered approach & takeoff
    if (sleighState === 'idle') {
      santaSleigh.el.style.opacity = '0';
      sleighWait -= dt * spd;
      if (sleighWait <= 0) {
        reroll(santaSleigh);
        sleighDir = Math.random() < 0.5 ? 1 : -1;
        sleighX = sleighDir === 1 ? -santaSleigh.w - 20 : W + 20;
        sleighY = Math.max(70, H * (0.14 + Math.random() * 0.22));
        sleighVx = sleighDir * 110 * spd;
        sleighVy = 0;
        sleighAngle = 0;
        sleighAge = 0;
        sleighLedgeId = null;
        sleighState = 'flying_in';
        if (onSleighEvent) onSleighEvent('enter');
      }
    } else if (sleighState === 'flying_in') {
      sleighAge += dt;
      if (!sleighLedgeId) {
        const wide = ledges.find((l) => {
          const s = pickUncoveredSpot(l, 90);
          return s && s.x2 - s.x1 >= 180;
        });
        if (wide) sleighLedgeId = wide.id;
      }
      const targetLedge = sleighLedgeId ? byId.get(sleighLedgeId) : null;
      const targetSpot = targetLedge ? pickUncoveredSpot(targetLedge, 85) : null;

      if (targetLedge && targetSpot) {
        const landX =
          sleighDir === 1
            ? targetSpot.x1 + 14
            : targetSpot.x2 - santaSleigh.w - 14;
        const landY = targetLedge.y - santaSleigh.h + 5;
        const dx = landX - sleighX;
        const dy = landY - sleighY;
        const dist = Math.hypot(dx, dy);

        // Smooth glide flare as it gets close to the window edge
        const glideBlend = clamp(dist / 130, 0, 1);
        const cruiseVx = (dx / Math.max(1, dist)) * 125 * spd;
        const walkVx = sleighDir * 44 * spd;
        const targetVx = lerp(walkVx, cruiseVx, glideBlend);
        const wave = Math.cos(sleighAge * 2.2) * 14 * glideBlend;
        const targetVy = clamp(dy * 2.1, -110 * spd, 110 * spd) + wave;

        sleighVx = lerp(sleighVx, targetVx, dt * 3.8);
        sleighVy = lerp(sleighVy, targetVy, dt * 4.2);
        sleighX += sleighVx * dt;
        sleighY += sleighVy * dt;

        const wantAng = clamp(Math.atan2(sleighVy, Math.max(25, Math.abs(sleighVx))), -0.3, 0.3) * glideBlend;
        sleighAngle = lerp(sleighAngle, wantAng, dt * 5);

        if (dist < 18 && Math.abs(dy) < 10) {
          sleighWalkTimer = 6 + Math.random() * 5;
          sleighState = 'walking_window';
          if (onWalkerLand) onWalkerLand(sleighX + santaSleigh.w * 0.5, targetLedge.y);
          if (onSleighEvent) onSleighEvent('land');
        }
      } else {
        const targetVx = sleighDir * 112 * spd;
        const targetVy = Math.cos(sleighAge * 2.0) * 28 * spd;
        sleighVx = lerp(sleighVx, targetVx, dt * 3);
        sleighVy = lerp(sleighVy, targetVy, dt * 3);
        sleighX += sleighVx * dt;
        sleighY += sleighVy * dt;
        const wantAng = clamp(Math.atan2(sleighVy, Math.max(25, Math.abs(sleighVx))), -0.28, 0.28);
        sleighAngle = lerp(sleighAngle, wantAng, dt * 4.5);

        if (sleighAge > 3.5 && Math.random() < 0.025) {
          sleighState = 'flying_to_ground';
        } else if (sleighX < -santaSleigh.w - 60 || sleighX > W + 60) {
          sleighState = 'idle';
          sleighWait = 20 + Math.random() * 18;
        }
      }
      if (onSleighTrail && Math.random() < 0.35) {
        onSleighTrail(sleighX + (sleighDir === 1 ? 16 : santaSleigh.w - 16), sleighY + santaSleigh.h - 10);
      }
    } else if (sleighState === 'walking_window') {
      const ledge = sleighLedgeId ? byId.get(sleighLedgeId) : null;
      const spot = ledge ? pickUncoveredSpot(ledge, 40) : null;
      if (!ledge || !spot) {
        // Window closed or covered: lift smoothly into flight with a gentle upward hop!
        sleighVy = Math.min(sleighVy, -45 * spd);
        sleighState = 'flying_to_ground';
        if (onWalkerLand) onWalkerLand(sleighX + santaSleigh.w * 0.5, sleighY + santaSleigh.h);
      } else {
        sleighVx = lerp(sleighVx, sleighDir * 44 * spd, dt * 4.5);
        sleighX += sleighVx * dt;
        const targetY = ledge.y - santaSleigh.h + 5;
        sleighY = lerp(sleighY, targetY, dt * 10);
        sleighVy = 0;
        sleighAngle = lerp(sleighAngle, 0, dt * 6);
        sleighWalkTimer -= dt;
        const hitEnd =
          (sleighDir === 1 && sleighX + santaSleigh.w >= spot.x2 - 8) ||
          (sleighDir === -1 && sleighX <= spot.x1 + 8);
        if (hitEnd || sleighWalkTimer <= 0) {
          sleighVy = -35 * spd;
          sleighState = 'flying_to_ground';
        }
      }
    } else if (sleighState === 'flying_to_ground') {
      sleighAge += dt;
      const center = clamp(sleighX + santaSleigh.w * 0.5 + sleighDir * 70, 80, W - 80);
      const d = surfaceAtX(center);
      const targetY = H - d - santaSleigh.h + 6;
      const dy = targetY - sleighY;
      const flare = clamp(Math.abs(dy) / 110, 0, 1);

      const targetVx = sleighDir * lerp(52, 96, flare) * spd;
      const targetVy = clamp(dy * 1.7, -65 * spd, 120 * spd) + Math.sin(sleighAge * 2.2) * 12 * flare;
      sleighVx = lerp(sleighVx, targetVx, dt * 3.2);
      sleighVy = lerp(sleighVy, targetVy, dt * 3.6);
      sleighX += sleighVx * dt;
      sleighY += sleighVy * dt;

      const wantAng = clamp(Math.atan2(sleighVy, Math.max(25, Math.abs(sleighVx))), -0.28, 0.28) * flare;
      sleighAngle = lerp(sleighAngle, wantAng, dt * 4.5);

      if (onSleighTrail && Math.random() < 0.35) {
        onSleighTrail(sleighX + (sleighDir === 1 ? 16 : santaSleigh.w - 16), sleighY + santaSleigh.h - 10);
      }

      if (sleighY >= targetY - 6 && d > 10) {
        sleighState = 'walking_ground';
        sleighWalkTimer = 6 + Math.random() * 5;
        if (onWalkerLand) onWalkerLand(sleighX + santaSleigh.w * 0.5, H - d);
      } else if (sleighX < -santaSleigh.w - 60 || sleighX > W + 60) {
        sleighState = 'idle';
        sleighWait = 20 + Math.random() * 18;
      }
    } else if (sleighState === 'walking_ground') {
      sleighVx = lerp(sleighVx, sleighDir * 50 * spd, dt * 4);
      sleighX += sleighVx * dt;
      const slope = sampleSlope(sleighX, santaSleigh.w, W, H, surfaceAtX);
      sleighY = lerp(sleighY, H - slope.midD - santaSleigh.h + 6, dt * 10);
      sleighVy = 0;
      sleighAngle = lerp(sleighAngle, sleighDir < 0 ? -slope.angle : slope.angle, dt * 5);
      sleighWalkTimer -= dt;
      if (sleighWalkTimer <= 0 || sleighX < 20 || sleighX > W - santaSleigh.w - 20) {
        sleighState = 'takeoff';
        if (onSleighEvent) onSleighEvent('takeoff');
      }
    } else if (sleighState === 'takeoff') {
      sleighAge += dt;
      const targetVx = sleighDir * 122 * spd;
      const targetVy = -72 * spd + Math.sin(sleighAge * 2.6) * 12;
      sleighVx = lerp(sleighVx, targetVx, dt * 2.8);
      sleighVy = lerp(sleighVy, targetVy, dt * 2.4);
      sleighX += sleighVx * dt;
      sleighY += sleighVy * dt;
      const wantAng = clamp(Math.atan2(sleighVy, Math.max(25, Math.abs(sleighVx))), -0.32, 0.32);
      sleighAngle = lerp(sleighAngle, wantAng, dt * 4.5);

      if (onSleighTrail && Math.random() < 0.4) {
        onSleighTrail(sleighX + (sleighDir === 1 ? 16 : santaSleigh.w - 16), sleighY + santaSleigh.h - 10);
      }
      if (sleighY < -santaSleigh.h - 40 || sleighX < -santaSleigh.w - 60 || sleighX > W + 60) {
        sleighState = 'idle';
        sleighWait = 22 + Math.random() * 20;
      }
    }

    if (sleighState !== 'idle') {
      const isFlying =
        sleighState === 'flying_in' ||
        sleighState === 'flying_to_ground' ||
        sleighState === 'takeoff';
      santaSleigh.el.classList.toggle('flying', isFlying);
      santaSleigh.el.style.opacity = '0.97';
      // Put rotate BEFORE scaleX(-1) so slope/flight pitch matches visual direction cleanly!
      const signedAngle = sleighDir < 0 ? -sleighAngle : sleighAngle;
      const flip = sleighDir < 0 ? ' scaleX(-1)' : '';
      santaSleigh.el.style.transform = `translate3d(${sleighX}px, ${sleighY}px, 0) rotate(${signedAngle.toFixed(3)}rad)${flip}`;
    }
  }

  window.SnowAtmosphere = { update };
})();
