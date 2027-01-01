// The five local rules, checked in this order: the first match wins.
export const STAGES = ['Code Integration', 'Build', 'Test', 'Containerize', 'Deploy'];

export const RULES = [
  {
    key: 'build',
    re: /compile|syntax|module not found|build failed/i,
    severity: 'high',
    stage: 'Build',
    fix: [
      'Re-run dependency installation and lock versions in package manifest',
      'Fix compilation errors and verify branch build locally',
      'Add build cache cleanup step before compile',
    ],
  },
  {
    key: 'test',
    re: /assertion|test failed|integration timeout|coverage/i,
    severity: 'medium',
    stage: 'Test',
    fix: [
      'Inspect failed test suite and stabilize flaky tests',
      'Increase test timeout budget for integration scenarios',
      'Enforce pre-merge test checks in pull requests',
    ],
  },
  {
    key: 'config',
    re: /invalid yaml|manifest|env var|configuration/i,
    severity: 'high',
    stage: 'Deploy',
    fix: [
      'Validate manifest schema before deployment',
      'Add environment variable validation gate in pipeline',
      'Use dry-run deployment for Kubernetes manifests',
    ],
  },
  {
    key: 'dependency',
    re: /version conflict|dependency|peer dep|lockfile/i,
    severity: 'medium',
    stage: 'Build',
    fix: [
      'Pin dependency versions and regenerate lockfile',
      'Run vulnerability and compatibility checks',
      'Separate build-time and runtime dependencies',
    ],
  },
  {
    key: 'infrastructure',
    re: /oomkilled|insufficient memory|cpu throttling|resource quota/i,
    severity: 'critical',
    stage: 'Deploy',
    fix: [
      'Increase memory request and limit for affected workloads',
      'Apply horizontal pod autoscaling policy',
      'Add pre-deployment resource capacity check',
    ],
  },
];

export const SAMPLES = [
  ['Out of memory', 'Deployment failed: Pod terminated with OOMKilled due to memory limits.'],
  ['Missing module', 'Build failed: Module not found error while compiling service dependencies.'],
  ['Failing test', 'Test failed: Assertion mismatch in checkout workflow integration suite.'],
  ['Version conflict', 'Version conflict detected in dependency lockfile, install aborted.'],
  ['Bad manifest', 'Deploy blocked: Invalid YAML manifest and missing environment variables.'],
];

export function diagnose(log) {
  const rule = RULES.find((r) => r.re.test(log));
  if (!rule) return null;
  // `sev` is the name the clue wall in the 3D room expects.
  return { ...rule, sev: rule.severity, log, hit: log.match(rule.re)[0], k: STAGES.indexOf(rule.stage) };
}
