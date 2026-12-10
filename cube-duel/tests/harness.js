// Minimal test harness (plain node, no framework).
const results = [];
export function test(name, fn) {
  const t0 = Date.now();
  try {
    const r = fn();
    if (r === false) throw new Error('returned false');
    results.push({ name, pass: true, ms: Date.now() - t0 });
    console.log(`  PASS  ${name}  (${Date.now() - t0} ms)`);
  } catch (e) {
    results.push({ name, pass: false, ms: Date.now() - t0, error: e.message });
    console.log(`  FAIL  ${name}\n        ${e.message}`);
  }
}
export function assert(cond, msg) { if (!cond) throw new Error(msg || 'assertion failed'); }
export function summary() {
  const failed = results.filter((r) => !r.pass);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  return failed.length;
}
