import { Callout, Page, Stack, ViewBar } from "../design/index.ts";

/**
 * What a browser the daemon refuses sees in place of the program: how the
 * owner signs in, and why a sign-in that worked can stop working.
 */
export function SignIn({ refused }: { refused?: boolean }) {
  return (
    <>
      <ViewBar title="Sign in" />
      <Page>
        <Stack gap="3" class="measure">
          <p class="t-lede">
            {refused === true
              ? "The owner token this browser kept is no longer the program’s: its file was deleted, and the daemon made a new one when it restarted."
              : "This browser isn’t signed in as the program’s owner, so the daemon won’t show it the program."}
          </p>
          <p>
            On the machine the daemon runs on, run <code>pnpm ui</code> in the
            agent-programs checkout. It opens this UI in your browser, signed
            in, for the program started most recently; name a program’s folder
            after it to open another. With <code>--print</code> it prints the
            address instead, to open in another browser.
          </p>
          <p>
            The browser stays signed in, across daemon restarts, until you sign
            out in Settings.
          </p>
          <Callout icon="key" title="Nothing else signs you in">
            There are no accounts or passwords. <code>pnpm ui</code> reads the
            owner token from the program’s folder, which only you can read, and
            hands it to this browser in the address’s fragment, which never
            reaches a server or a log.
          </Callout>
        </Stack>
      </Page>
    </>
  );
}
