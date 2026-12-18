import { Doc, P, List, Li, ref } from "tskb";

const PackageRoot = ref as tskb.Folders["TSKB.Package.Root"];
const NpmReadme = ref as tskb.Files["npm.README.md"];
const CliFolder = ref as tskb.Folders["tskb.cli"];
const JsxModule = ref as tskb.Modules["runtime.jsx"];
const RegistryModule = ref as tskb.Modules["runtime.registry"];
const SkillGenModule = ref as tskb.Modules["cli.utils.skill-generator"];
const CopilotGenModule = ref as tskb.Modules["cli.utils.copilot-instructions"];

export default (
  <Doc explains="When must the npm README.md be updated?" priority="constraint">
    <P>
      {NpmReadme} is the first thing users see on npm, and it is published with {PackageRoot}.
      Update it in the same change whenever something users can see changes:
    </P>
    <List>
      <Li>a command or its options, in {CliFolder};</Li>
      <Li>
        a tag or a registry primitive, in {JsxModule} or {RegistryModule};
      </Li>
      <Li>
        the files the build writes, including those from {SkillGenModule} and {CopilotGenModule}.
      </Li>
    </List>
  </Doc>
);
