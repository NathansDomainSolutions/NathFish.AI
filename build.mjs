import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

// Only the dialect attribute and export ABI differ on the portable build.
const src = readFileSync('angler.rt', 'utf8')
  .replace('#![dialect(Rust)]', '#![no_std]\n#[panic_handler] fn panic(_: &core::panic::PanicInfo) -> ! { core::arch::wasm32::unreachable() }')
  .replaceAll('pub fn ', '#[unsafe(no_mangle)] pub extern "C" fn ')
execFileSync('rustc', ['--crate-name', 'angler', '--edition=2024', '--target', 'wasm32-unknown-unknown',
  '--crate-type=cdylib', '-O', '-C', 'overflow-checks=yes', '-C', 'strip=symbols', '-o', 'site/angler.wasm', '-'], {input:src,stdio:['pipe','inherit','inherit']})
