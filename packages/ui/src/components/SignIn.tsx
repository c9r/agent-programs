import { Callout, Card, CardBody } from '../design/index.ts';

/**
 * What a browser the daemon refuses sees in place of the program: how the owner
 * signs in, and why a sign-in that worked can stop working.
 */
export function SignIn() {
  return (
    <div class="page">
      <header class="page-head">
        <h1>Sign in</h1>
        <p class="t-lede">This browser isn't signed in as the program's owner, so the daemon won't show it the program.</p>
      </header>
      <Card>
        <CardBody>
          <div class="sign-in">
            <p>When the daemon starts, it prints a one-time login link in its terminal, on the line that starts <code>owner UI:</code>. Open that link in this browser to sign in.</p>
            <p>Each link works once. If you've used yours, or the daemon has restarted since you signed in, start the daemon again: it prints a new link. A restart signs every browser out, because each start makes a new owner token.</p>
            <Callout icon="key" title="Nothing else signs you in">There are no accounts or passwords. The link the daemon prints is the only way in.</Callout>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
