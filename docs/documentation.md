---
description: "The reference for OPM Studio, the browser-based editor for the Open Processing Model: projects and their files, the editor window and its output formats, the visual ODD editor, schemas and validation, file upload and folder synchronization."
---

# Documentation

This page describes the parts of OPM Studio – and explains what you can do with them. If you would rather learn by doing, start with the [Your first project](/tutorials/first-project) tutorial, and come back here later.

## Open the app

Go to [OPM Studio](https://studio.e-editiones.org/). The first visit downloads the processing environment, which can take a minute. Later visits load from the browser's cache and also work offline.

OPM Studio counts a few anonymous usage events, such as a project being created or reopened, with [GoatCounter](https://www.goatcounter.com/). No content from your projects is sent anywhere, and no cookies are set. The numbers help us to gauge interest and apply for funding to keep the project maintained.

## Project page

The project page is where you create, open and import projects. It opens when no project is loaded, or when you choose **All projects…** from the project menu.

<img src="/screenshots/start.webp" alt="The project page" width="640" loading="lazy">

On your first visit, **Explain the interface** in the banner at the top offers a short tour of this page. The compass icon in the top bar runs it again at any time; inside a project it gives a tour of the editor window instead.

If you would rather learn by doing, click **Try it hands-on** in the same banner. This creates a new project named `workshop`, and a guide in the corner of the window takes you through a first change: you mark up a name in a letter and then change how names look, on the web and in print. The guide notices when a step is done; **Do it for me** helps if you get stuck. You can end it at any time and keep the project.

**Open a project** lists the projects saved in your browser. **Open** reopens one, **✕** deletes it. **Import .zip file…** allows you to import a project (your previous export, or a project received from someone else), and **Open project folder…** opens a project folder on disk (see [Directory synchronization](#directory-synchronization)). 
<!--While a project is open, **Back to project** returns to it.-->
<!--MT: how does it differ from Open? I think it's unnecessary. -->

**Start a project** offers two ways to begin. Enter a name if you'd like to pick your own; otherwise one is chosen for you.

- **Start from an example** creates a complete project with ODD, templates and sample documents. Click a card to open it.
- **Create a new project** starts from scratch. Pick the **document type** (TEI, DocBook or JATS) and click **Create project**. The project will be set with a minimal sample document, the standard templates and an ODD which inherits the default rules for that document type.

You can also select one or more **profiles**. A profile adds a ready-made feature to the project, such as a register of the people and places a document mentions, links to the previous and next letter of a correspondence, a facsimile viewer, or a search for the static site. **Readme** explains what each one does and what it expects of your documents. You can also manually enable a profile later, by listing it under `profiles` in the `[project]` section of `opm.toml`.

Projects are **stored in the browser** and saved as you type. Clearing the browser's data removes them, so use the download arrow in the top bar (**Export .zip**) to keep a copy on your disk. The zip is an ordinary OPM project: unzip and run it with the `opm` command-line tool, or bring it back into OPM Studio on any machine with **Import .zip…**.

While a project is open, click the dropdown with its name in the top bar to switch to another project, to return to the *Project* page, or to connect the project to a folder on disk.

<img src="/screenshots/project-menu.webp" alt="The project menu" width="520" loading="lazy">

## Key folders and files

Every transformation is based on three principal inputs:

1. one or more __XML sources__ in folder `data`
2. an __ODD__, which defines the transformation rules (folder `odd`)
3. a __template__ containing the outer frame into which the content is rendered (folder `templates`)

Each of those may come with auxiliary files, e.g. CSS stylesheets or assets like images.

To keep things simple, the folder structure in OPM Studio is fixed. Uploading a file will automatically sort it into suitable folder.

A fourth file, `opm.toml`, ties everything together. It specifies the ODD to use, the template for each output format and a few other settings. OPM Studio adjusts it for you – every time you select a template or make an uploaded ODD the project's ODD. `opm.toml` may also contain more complex configurations. Refer to the [opm documentation](https://opm.e-editiones.org/guide/configuration/) for the full list of options.

## The editor window

The editor window has three parts: the file listing on the left, the editor in the middle and the output on the right. The output pane shows the open XML document transformed with the project's ODD.

![The editor window: files, editor and the print output of the monograph example](/screenshots/workspace.webp)

Above the list of files, the **Pipeline** box shows which files take part in the current transformation: the source document, the ODD, and, the template (for formats which use them). Click an entry to open the file. The file's location in the list is synchronously highlighted, with their role marked as well.

<img src="/screenshots/files.webp" alt="The Pipeline box above the file list" width="248" loading="lazy">

Clicking a file in the `data` folder opens it for editing in the main pane. For XML files it also makes it the document being transformed. There is no need to save: the output is refreshed a moment after you stop typing.

The arrows at the right end of the editor's and the output's toolbar expand that pane to the whole window; click again to go back. Drag the border between editor and output to change their widths, or double-click it to reset them.

### Output formats

Use the buttons at the top of the output pane to switch formats. Point at a button to see a short description of what it produces.

- **web** shows a single HTML page.
- **print** shows an HTML page laid out for printing, paged on screen with [Paged.js](https://pagedjs.org). 
- **markdown** shows the Markdown text rendered as HTML.
- **typst** compiles the output to PDF.
- **epub** and **docx** cannot be previewed, so they offer a download instead.

Where a format has a source form, **Rendered** and **HTML** (or **PDF**, **Typst**, and **Markdown**) buttons switch between the preview and the source code. The download button next to them saves the output to your filesystem, and the line at the bottom of the pane shows the equivalent `opm` command which produces the same result on the command line, outside the browser.

The **print** output has a **Print** button which opens the browser's print dialog.

The **website** format is based on **web**, but splits the output into an entire website of linked pages instead of a single one. How it splits is set under `[chunking]` in `opm.toml`. **Document** chunks just the open document, again after every edit. **Collection** chunks every XML file in the document's folder into one site, with an index page listing them. As this takes longer, a collection is only built on request: after editing, click **Rebuild** to bring it up to date. The download button saves the entire generated site as a zip.

![The correspondence example chunked as a collection: an index page leading to every letter](/screenshots/chunk-collection.webp)

For the formats which use a template, the **Template** dropdown in the toolbar below the output buttons lets you switch to another one available from the `templates` folder.

## Changing the ODD

Though OPM Studio focuses on the presentation, an ODD may (and should) also define other aspects: most important, the schema being used. It may also contain documentation to describe e.g. encoding guidelines or editorial decisions. The ODD editor in OPM Studio covers the presentation and the schema aspect. You can switch between the two using the **Processing** and **Schema** buttons above the list of elements to switch between them. **Processing** shows the *processing model*, which determines how each element is turned into output: that a `<p>` becomes a paragraph, a `<head>` a heading, a `<note>` a footnote, and (indirectly) how each of them should look. **Schema** determines what your XML documents may contain in the first place: which elements and attributes are available, where they may be used, and which values they accept. The two are independent of each other: changing the schema does not alter the output, and changing the processing model does not affect which documents are valid. You can use an ODD for either purpose or for both.

### Changing the appearance

Open the ODD by clicking it in the Pipeline box. OPM Studio shows it in a visual editor, so you do not have to write XML yourself. If you prefer to work with the XML directly, switch to **Source** at the top right of the editor; **Visual** takes you back. Both views edit the same file, and you can switch between them at any time.

Make sure **Processing** is selected. On the left of the visual editor is the list of elements your ODD defines rules for. A new project starts with an empty list, because its ODD inherits all rules from one of the default ODDs shipped with opm. You only need to add the elements whose output you want to change. Type the name of an element into the **Add element…** field and press Enter. If the default ODD already has rules for that element, they are copied over, so you can adapt them rather than start from zero. Use the **Filter** field to find an element in a long list.

![The visual ODD editor](/screenshots/odd-visual.webp)

Selecting an element shows its rules on the right. In ODD terms these are called *models*. Each model has a **behaviour**, which says what kind of thing the element becomes: a `paragraph`, a `heading`, an `inline` piece of text, a `note`, a `link`, a `list` and so on. A model may also have:

- a **predicate**, an XPath expression which limits the model to occurrences of the element, matching a certain condition, e.g. `@rend='italic'`
- an **output**, which limits it to a specific output format, e.g. `print` or `web`
- a **cssClass**, which set a CSS class on the output, to style it from an external CSS file (preferred styling method)
- **renditions**, which hold the CSS styling directives, written directly in the ODD
- **parameters**, which set content or parameter values specific to the behaviour

When an element has several models, they are evaluated from the top, and the first one whose predicate matches wins. Drag the cards to change their order. The model marked **default** is the one that applies to the current output format whenever no model above it matches.

The mode of an element (shown next to its name) controls how your ODD combines with the inheritance chain. **change** replaces all the inherited rules for this element, while **add** defines rules for an element the default ODD does not cover yet.

As with the XML, your changes show up in the output a moment after you make them. The **book** icon above the editor builds a small website documenting the ODD, which opens in the output pane. In the source view, a **format** button next to it tidies the indentation of the ODD.

For a first hands-on, continue with the [tutorial](/tutorials/first-project). To learn more about the ODD specification and extensions implemented by `OPM`, refer to the following sources:

* [Gentle Introduction to TEI Publisher](https://tei-publisher.org/exist/apps/tei-publisher/doc/quickstart.xml?id=pm-tutorial#pm-tutorial) explains core concepts in the tutorial
* TEI Publisher [Reference Manual](https://tei-publisher.org/exist/apps/tei-publisher/doc/documentation.xml?id=pm-concepts#pm-concepts)
* the [OPM documentation](https://opm.e-editiones.org/guide/odd-files/) explains all features supported by `opm` as well as the differences between implementations

### Changing the schema

The TEI defines several hundred elements, and most projects need only a fraction of them. By limiting the schema to what you actually use, you get shorter lists of suggestions while editing, and mistakes are noticed which the complete TEI would let pass. Click **Schema** to see this side of the ODD. Only TEI allows you this kind of customizability, so the buttons do not appear if your ODD is written for DocBook or JATS. Those will always use the offical schemas.

![The Schema view of the visual ODD editor, with a list of values for the type attribute of persName](/screenshots/odd-schema.webp)

**Choosing modules and elements.** The TEI groups its elements into modules, such as `namesdates` for names and dates or `drama` for plays. They are listed on the left, together with the number of elements your schema takes from each. A new project includes all of TEI. Click a module to see its elements with a short description of each. Clear the checkbox next to an element to remove it from the schema, or **use this module** to leave out the entire module.

**Customizing an element.** Click the name of an element in a module, or type it into the **Add element…** field and press Enter. The right side then shows what the TEI says about the element. It is added to your ODD only once you change something:

- **Description** explains what the element is used for in your project. If you leave it empty, the description given by the TEI applies.
- **Classes and content** determine where the element may appear, which attributes it shares with others, and what it may contain. Click the pencil to change them. Most projects can leave this part alone.
- **Attributes** lists all attributes of the element. For each of them you can choose whether it is optional, recommended or required, or remove it with the bin icon. The **+** adds an attribute of your own. **Restore** takes back a change.

**Limiting the values of an attribute.** Click the name of an attribute to open it, choose the type of list next to **Values**, and add the values with the **+**, each with a description if you like. In a **closed** list, only these values are allowed; in a **semi** or **open** list, they are suggestions and others are accepted as well. In the screenshot above, the `@type` of a `<persName>` has to be either `historical` or `fictional`.

**Adding a new element.** If you type a name the TEI does not know into **Add element…**, a new element is created. It is best to give it a namespace of its own, to make clear that it is not part of the TEI.

OPM Studio checks your TEI documents against the customized schema and uses it for autocompletion, unless you named another schema for them: see [Using a RELAX NG schema](#using-a-relax-ng-schema).

## File upload

To add files to a project, hover a folder in the file list and click its ↑ button: the file picker opens and everything you pick lands in that folder. You can also drag files from your computer onto a folder in the list; dropped onto a file, they land next to that file, and dropped anywhere else in the window they are sorted by type.

The type-based sorting puts each file in the folder where opm expects it: XML documents go to `data`, ODDs and the CSS files they refer to go to `odd`, RELAX NG schemas (`.rng`) go to `schema`, and everything else, such as templates, stylesheets and images, goes to `templates`. Use the folder buttons when you want a file somewhere else — an image a document refers to, for instance, belongs next to that document, not in `templates`.

When you upload a new ODD, OPM Studio asks whether it should become the project's ODD. When you upload a schema, it asks whether the editor should use it for autocompletion (see [Autocompletion and schemas](#autocompletion-and-schemas)). When you upload an XML document, it becomes the document being transformed. A single `.zip` file is treated differently: it is imported as a new project of its own (see below).

To create an empty file instead, use the new-file button above the file list. To add a subfolder, such as `letters` in `data`, point at the folder in the file list and click its + button; you can then drop files onto the new folder or upload into it with its ↑ button. To move a file or folder within the project, drag it in the file list onto another folder, onto a file to put it beside that file, or onto the empty space below the list to move it to the top level.

## Directory synchronization

In Chrome, Edge and other Chromium browsers you can also open a folder on disk with **Open folder…**. The project then stays in sync with that folder while the page is open.

The folder must be an opm project, i.e. contain an `opm.toml` as created by `opm init`. To link a project you already have in the browser to a folder, choose **Sync with folder…** from the project menu. If the folder is not empty, its files are merged with the project.

Changes flow both ways: edit a file in OPM Studio and it is written to disk; edit it in your favourite editor and OPM Studio picks it up. This lets you combine the live preview with the tools you are used to, and keep the project under version control with git.

While a folder is linked, the top bar shows its name and the state of the sync. If a file has changed both in the browser and on disk since the last sync, OPM Studio asks which version to keep, or whether to keep both. After the page has been reloaded, the browser may ask for permission to access the folder again: click the indicator in the top bar to grant it. **Stop syncing with …** in the project menu unlinks the folder; both the folder and the project stay as they are.

Firefox and Safari do not allow web pages to write to folders, so these options are not shown there. Use **Export .zip** and **Import .zip…** instead.

## Editing XML

Five commands help with markup. They are available from the editor's context menu (right click; hold <kbd>Shift</kbd> for the browser's own menu), by keyboard, and in the ODD editor all but splitting also from the buttons above a template.

| Command | Windows / Linux | Mac |
|---|---|---|
| Surround the selection with an element | <kbd>Ctrl</kbd>+<kbd>E</kbd> | <kbd>⌘</kbd>+<kbd>E</kbd> |
| Select the element around the cursor; press again for its parent | <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>E</kbd> | <kbd>⇧</kbd>+<kbd>⌘</kbd>+<kbd>E</kbd> |
| Split the element around the cursor in two, at the cursor | <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Enter</kbd> | <kbd>⇧</kbd>+<kbd>⌘</kbd>+<kbd>Return</kbd> |
| Remove the tags of the element around the cursor, keeping its content | <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>X</kbd> | <kbd>⇧</kbd>+<kbd>⌘</kbd>+<kbd>X</kbd> |
| Comment the selected lines out, or in again (also in CSS and TOML) | <kbd>Ctrl</kbd>+<kbd>/</kbd>, or <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>7</kbd> on German keyboards | <kbd>⌘</kbd>+<kbd>/</kbd>, or <kbd>⇧</kbd>+<kbd>⌘</kbd>+<kbd>7</kbd> on German keyboards |

The preferences (the sliders icon in the top bar) set the editor's font and size, how many spaces one indentation step takes (4 unless you change it), and whether long lines wrap. Preference settings are kept in your browser.

**Split element** ends the element at the cursor and starts another of the same name, with the same attributes except `xml:id`, which must stay unique. Use it to break a paragraph in two, for example.

**Surround with element** asks for the element's name below the text. When the document has a schema, it lists the elements the schema allows at that point, with a short description of each: type to narrow the list, choose with the arrow keys and press <kbd>Enter</kbd>. Only elements from the list are accepted. To add attributes, press <kbd>Tab</kbd> to complete the name and type them after it, e.g. `persName ref="#gorbachev"`. Without a schema, any name may be typed.

## Editing opm.toml

`opm.toml` is checked and completed too, against the list of settings `opm` understands. Misspelled or unknown settings are flagged as warnings, with a suggestion where one is close (*Did you mean "odd"?*). Values of the wrong kind, such as text where a number is expected, are errors. If `opm.toml` cannot be read at all, for example because a quote is missing, the transformation stops and the output pane says where the problem is.

![Completing a setting in opm.toml, with its description](/screenshots/opm-toml.webp)

Start typing and the editor offers suggestions for what the current section may hold, with a short description of each; after `[` it offers section names, and after `=` the allowed values. Point at a setting or section name to see what it does and what its default is. The [opm documentation](https://opm.e-editiones.org/guide/configuration/) has the full list.

## Autocompletion and validation

While you edit an XML document, the editor checks it against its schema and suggests what may come next.

**Autocompletion.** Type `<` and the editor suggests the elements allowed at that point, in document order: right after `<TEI>`, only `<teiHeader>`. Inside a start tag it offers the attributes not yet set, and inside an attribute value the values the schema lists. Each comes with a short description where the schema has one. Between tags, press <kbd>Ctrl</kbd>+<kbd>Space</kbd> (on a Mac, <kbd>Option</kbd>+<kbd>I</kbd> works too) to insert a whole element.

**Validation.** After a short pause in typing, problems are underlined, marked with a dot beside the line number, and explained when you point at them, for example *`<div>` is not allowed here* or *"maybe" is not a valid value for @cert*. The badge above the editor sums up the result: **Valid**, or the number of errors. Click it to jump to the next problem.

### Using a RELAX NG schema

For each XML document, OPM Studio looks for a schema in this order:

1. **An `<?xml-model?>` instruction in the document** naming a RELAX NG schema in the project. The path is relative to the document:

   ```xml
   <?xml-model href="../schema/letters.rng" type="application/xml" schematypens="http://relaxng.org/ns/structure/1.0"?>
   ```

   Locations pointing at a web address (`https://…`) are skipped, as the web browser is not allowed to load schemas from external locations. The published addresses of the TEI (`tei_all.rng`), DocBook and JATS schemas are the exception: OPM Studio uses its own copy of these.
2. **The `[editor]` section of `opm.toml`**, naming a schema for every document in the project that has no `<?xml-model?>` of its own. It does not apply to ODD files. The path is relative to the project folder:

   ```toml
   [editor]
   schema = "schema/letters.rng"
   ```

3. **The project's ODD**, for TEI documents. If the ODD named in the `[transform]` section of `opm.toml` customizes TEI, for example by selecting modules or changing attributes, OPM Studio compiles a schema from it in the background. Until that is ready, the badge above the editor says **Compiling ODD…** and the complete TEI schema is used. After you change the ODD, the schema is compiled again. ODDs that only contain processing instructions are passed over, as are those for DocBook and JATS.
4. **TEI, DocBook and JATS documents** otherwise get the complete TEI P5, DocBook 5.2 and JATS 1.3 Archiving (with MathML 3) schema respectively, recognized by the document's namespace, root element or doctype.
5. Other documents are neither checked nor completed.

Point at the badge above the editor to see which schema is in use and why. A warning sign on the badge means that the document names a schema OPM Studio cannot find, or that the ODD could not be compiled.

An ODD written for one kind of document may not suit the others in a project: a register of persons will show errors if the ODD only describes letters. Name another schema in such files, for example the complete TEI:

```xml
<?xml-model href="https://tei-c.org/release/xml/tei/custom/schema/relaxng/tei_all.rng" type="application/xml" schematypens="http://relaxng.org/ns/structure/1.0"?>
```

### Using your own RELAX NG schema

Upload the `.rng` file. OPM Studio puts it into the `schema` folder and asks whether to use it as the project's schema.

A few things to keep in mind:

- The schema must use the XML syntax of RELAX NG (`.rng`). The compact syntax (`.rnc`) and XML Schema (`.xsd`) are not read. Tools such as [trang](https://relaxng.org/jclark/trang.html) convert both to `.rng`.
- A schema split over several files, joined with `include` or `externalRef`, needs all of them. Upload them together, so they land in the same folder and the relative links between them still work.
- For a TEI customization that is not the project's ODD, export the RELAX NG from its ODD, for example with [Roma](https://roma.tei-c.org/) or [TEIGarage](https://teigarage.tei-c.org/).
- A large schema takes up to a second to read the first time a document using it is opened. The editor stays usable meanwhile; checks and suggestions start once the schema is ready.

### Limits

- A syntax error, such as a tag that is not closed, is reported on its own: the checks against the schema stop there until it is fixed.
- Schematron rules, whether in a separate file or embedded in the schema, are not checked.
- Suggestions depend on everything before the cursor. If the cursor is inside an element that is not allowed at its position, for example a `<hi>` placed directly in a `<div>`, or a `<text>` that comes before the required `<teiHeader>`, the editor cannot suggest anything there until that error is fixed. Errors in elements that are already closed, such as an unknown element or an invalid attribute value, do not affect suggestions further on.
