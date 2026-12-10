# typography add-role

Add a role to a project that already has typesail: ask what the text is for and how big it is, propose a name and steps that fit the system's rules and the project's other roles, write the role into `typography.config.ts`, regenerate, and check the result. Markup stays as it is: moving the text onto the new classes is the user's next step.

## 1. Survey

[Survey](SKILL.md#survey) the package manager, config and generate script, and also:

- **Roles**: each role's name, purpose, face, offers and the snippets it extends, and each step's font size and leading. The generated `typography.md` has them resolved.
- **Prefixes**: the config's `prefix`, which the naming rules in step 3 depend on.

Done when each item has a value, and every existing step is listed with its font size and leading.

## 2. Ask the user

Ask in one message. Where the request already answers a question, put that answer in it for the user to confirm.

- **Purpose**: what the text is and where it appears. It becomes the role's `purpose` ([Roles, sizes and weights](https://github.com/klink-ing/typesail#roles-sizes-and-weights)), so ask for one sentence like the other roles' purposes.
- **Sizes**: how many, and each one's font size and leading, or where the text appears now (a component, a page, a design) so the values can come from there.
- **Weights**: the default weight, and any others the text needs ([Weights and faces](https://github.com/klink-ing/typesail#weights-and-faces)).
- **Family and style**: the font family, plus any other type property the text always has, such as italic.

If the answer points at markup, read it and turn its utilities into values, using the Tailwind theme the project's entry CSS defines.

Done when the user has answered, and every size has a font size and a leading.

## 3. Propose the role

Compare the purpose with the existing roles first. If one already covers the text, show the user its classes and ask whether they'll do; carry on only if the user still wants a new role. Then draft:

- **Name**: a short noun for the kind of text, like the existing roles' names, that follows the naming rules in [Roles, sizes and weights](https://github.com/klink-ing/typesail#roles-sizes-and-weights) and isn't taken. When the purpose matches one of the [suggested names](https://github.com/klink-ing/typesail#suggested-names), use that one.
- **Steps**: one per size, numbered as [Styles](https://github.com/klink-ing/typesail#styles) describes, smallest first. Line them up with the role the new text sits closest to, so equal steps are about equal sizes: a quote's 1.25rem size takes `200` when `title-200` is 1.25rem. Name that role in the proposal.
- **Values**: the family the way the other roles set it (a snippet they extend, or `style`), the default weight as `face`, the other weights as `offers`, and each size's font size and leading, in the units the other roles write them in. A size that should grow with the viewport or a container takes `fluid()` ([Fluid sizes](https://github.com/klink-ing/typesail#fluid-sizes)).
- **Elements and mods**: element and mod values for this role only where the text needs its tags to look different from elsewhere, such as `<em>` inside text that's already italic ([Declaring elements and mods](https://github.com/klink-ing/typesail#declaring-elements-and-mods)). Raise that case with the user rather than deciding it.

Show the user the role as it will appear in the config, the classes it makes (`type-quote-200`, `type-quote-200-bold`, …), and the role you lined the steps up with. Ask them to approve it or change it, and wait for the answer before writing.

Done when the user has approved the role, with their changes applied.

## 4. Write the config

Add the approved role under `roles`, after the role its steps line up with. Add any snippet or fluid range it names that the config lacks, in their own sections. Leave every other node as it is.

Done when the config holds the approved role, and every snippet and range it names exists.

## 5. Regenerate and check

[Generate](SKILL.md#generate). The warnings to fix are the ones the new role brings; leave those that were there before it.

Done when generate exits 0 and the check passes.

## 6. Report

Tell the user:

- the new role's section of the generated `typography.md`, from its `## <name>` heading to the next heading, quoted as is;
- the files changed: the config and the generated files;
- any warning left from step 5, and why;
- next step: the places from step 2 where the text appears now, to move onto the new classes. Where the markup builds class names from parts, such as `` `type-quote-${size}` ``, [Styles](https://github.com/klink-ing/typesail#styles) says how Tailwind finds them.

Done when the report is sent.
