import assert from 'node:assert/strict';
import test from 'node:test';
import { runCli } from '../src/cli.ts';
import { COMMANDS, completionScript, SHELLS } from '../src/completions.ts';

test('every shell script names the program and every command', () => {
  for (const shell of SHELLS) {
    const script = completionScript(shell);
    assert.ok(script.includes('subedit'), `${shell} names the program`);
    for (const command of COMMANDS) {
      assert.ok(script.includes(command.name), `${shell} completes "${command.name}"`);
      for (const flag of command.flags ?? []) {
        const expected = shell === 'fish' ? `-l ${flag.slice(2)}` : flag;
        assert.ok(script.includes(expected), `${shell} completes ${flag} for ${command.name}`);
      }
    }
  }
});

test('each shell gets its own idiomatic script', () => {
  assert.match(completionScript('bash'), /^# bash completion for subedit\n_subedit\(\)/);
  assert.match(completionScript('bash'), /complete -F _subedit subedit\n$/);
  assert.match(completionScript('zsh'), /^#compdef subedit\n/);
  assert.match(completionScript('zsh'), /_describe 'command' commands/);
  assert.match(completionScript('fish'), /^# fish completion for subedit\n/);
  assert.match(completionScript('fish'), /complete -c subedit -n '__fish_use_subcommand' -a convert/);
  assert.match(completionScript('powershell'), /Register-ArgumentCompleter -Native -CommandName subedit/);
});

test('completions <shell> prints the script', () => {
  for (const shell of SHELLS) {
    const result = runCli(['completions', shell]);
    assert.equal(result.code, 0, shell);
    assert.equal(result.stderr, '');
    assert.ok(result.stdout.length > 0);
  }
});

test('an unknown shell is a usage error that lists the supported shells', () => {
  const result = runCli(['completions', 'tcsh']);
  assert.equal(result.code, 2);
  assert.match(result.stderr, /unknown shell "tcsh" \(expected bash, zsh, fish, powershell\)/);
});

test('completions without a shell is a usage error', () => {
  const result = runCli(['completions']);
  assert.equal(result.code, 2);
  assert.match(result.stderr, /completions needs a shell/);
});

test('completions rejects extra arguments and options', () => {
  assert.equal(runCli(['completions', 'bash', 'zsh']).code, 2);
  assert.equal(runCli(['completions', 'bash', '--to', 'vtt']).code, 2);
});

test('help lists the completions command', () => {
  assert.match(runCli(['--help']).stdout, /completions <bash\|zsh\|fish\|powershell>/);
});
