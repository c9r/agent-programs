import {
  ChoiceCards,
  Miniature,
  Setting,
  SettingsGroup,
  Stack,
} from "../design/index.ts";
import { setMode, useMode, useSystemScheme, type Mode } from "../lib/theme.ts";

/** This browser's color mode, an island: only this browser knows it. */
export function Appearance() {
  const mode = useMode();
  const system = useSystemScheme();
  return (
    <Stack as="section" gap="3" aria-labelledby="settings-appearance">
      <h2 id="settings-appearance">Appearance</h2>
      <SettingsGroup>
        <Setting
          name="Color mode"
          hint={
            <>
              For this browser only. System follows your device
              {system ? <>, which is set to {system} now</> : null}.
            </>
          }
        >
          <ChoiceCards<Mode>
            label="Color mode"
            value={mode}
            onChange={setMode}
            items={[
              {
                key: "system",
                label: "System",
                icon: "system",
                preview: <Miniature scheme="system" />,
              },
              {
                key: "light",
                label: "Light",
                icon: "light",
                preview: <Miniature scheme="light" />,
              },
              {
                key: "dark",
                label: "Dark",
                icon: "dark",
                preview: <Miniature scheme="dark" />,
              },
            ]}
          />
        </Setting>
      </SettingsGroup>
    </Stack>
  );
}
