import { Callout, ViewBar } from '../design/index.ts';

/**
 * What a browser the daemon refuses sees in place of the program: how the
 * owner signs in, and why a sign-in that worked can stop working.
 */
export function SignIn({ refused }: { refused?: boolean }) {
  return (
    <>
      <ViewBar title="Sign in" />
      <div class="page">
        <div class="sign-in">
          <p class="t-lede">{refused
            ? 'The daemon has restarted since this browser signed in, and each start makes a new owner token, so it no longer knows this browser.'
            : 'This browser isn’t signed in as the program’s owner, so the daemon won’t show it the program.'}</p>
          <p>On the machine the daemon runs on, run <code>pnpm ui</code> in the agent-programs checkout. It opens this UI in your browser, signed in, for the program started most recently; name a program’s folder after it to open another. With <code>--print</code> it prints the address instead, to open in another browser.</p>
          <p>The browser keeps the sign-in until you sign out in Settings or the daemon restarts. After a restart, run <code>pnpm ui</code> again.</p>
          <Callout icon="key" title="Nothing else signs you in">There are no accounts or passwords. <code>pnpm ui</code> reads the owner token from the program’s folder, which only you can read, and hands it to this browser in the address, which never reaches a server or a log.</Callout>
        </div>
      </div>
    </>
  );
}
