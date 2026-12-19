# Python side of the page: thin helpers over opm, called from runtime/opm.ts.
import json
import shutil
import sys
from pathlib import Path

from opm import Project
from opm.scaffold import EXAMPLES, VOCABULARIES, InitOptions, scaffold


def list_examples():
    return json.dumps([{'name': e.name, 'title': e.title, 'summary': e.summary} for e in EXAMPLES])


def list_vocabs():
    labels = {'tei': 'TEI', 'jats': 'JATS', 'docbook': 'DocBook'}
    return json.dumps([[v, labels.get(v, v)] for v in VOCABULARIES])


def list_profiles():
    from opm.profile import available_profiles, profile_readme, top_level_headings
    return json.dumps([
        {'name': p.name, 'description': p.description, 'readme': top_level_headings(profile_readme(p.path) or ''),
         'vocabularies': list(getattr(p, 'vocabularies', ()))}
        for p in available_profiles()
    ])


def reset_dir(d):
    shutil.rmtree(d, ignore_errors=True)
    Path(d).mkdir(parents=True)


def remove_path(p):
    p = Path(p)
    shutil.rmtree(p) if p.is_dir() else p.unlink()


# Projects made here never get README.md, AGENTS.md, CLAUDE.md or .gitignore:
# they live in the browser, not in a repository.
def init_project(d, vocab, templates, base=False, profiles=()):
    reset_dir(d)
    profiles = tuple(profiles.to_py() if hasattr(profiles, 'to_py') else profiles)
    return scaffold(InitOptions(directory=Path(d), vocabulary=vocab, templates=bool(templates), base=bool(base), bare=True, profiles=profiles)).sample_path


def copy_example(d, name, templates, base=False):
    reset_dir(d)
    return scaffold(InitOptions(directory=Path(d), example=name, templates=bool(templates), base=bool(base), bare=True)).sample_path


_project_root = None


def _use_project(root):
    """Make root the project Python imports from.

    The session outlives switching between projects, and most have an
    `extensions` package, so the one imported first would shadow the next:
    drop the previous project's import path and modules before root's are used.
    """
    global _project_root
    import importlib
    root = Path(root)
    if _project_root is not None and _project_root != root:
        prefix = str(_project_root) + '/'
        sys.path[:] = [p for p in sys.path if p != str(_project_root) and not p.startswith(prefix)]
        for name, module in list(sys.modules.items()):
            if (getattr(module, '__file__', None) or '').startswith(prefix):
                del sys.modules[name]
        importlib.invalidate_caches()
    _project_root = root
    if str(root) not in sys.path:
        sys.path.insert(0, str(root))
    return root


def convert(root, xml, mode):
    root = _use_project(root)
    project = Project.load(root / 'opm.toml')
    return _checked(root, lambda: project.transform(root / xml, mode=mode),
                    lambda: [project.module(mode, _odd_for(project, root, xml, mode))])


# The XPath problems of the last convert or chunk, for xpath_issues(). opm runs on
# despite them: an expression it cannot compile is skipped, one that fails at run
# time counts as false or empty, so without this the preview just stays the same.
_issues = []

# Reasons the compiler gives for expressions written for TEI Publisher's eXist
# runtime: deliberate in a shared ODD, so not worth a warning on every run.
# A plain syntax error reads "not XPath 3.1: …" and is reported.
_COMPAT_REASONS = ('eXist function', 'XQuery ')


def _checked(root, run, modules):
    """Call run(), collecting its XPath errors and the skipped expressions of the modules modules() returns."""
    from opm.runtime.xpath_diagnostics import collect_xpath_errors
    global _issues
    _issues = []
    with collect_xpath_errors() as log:
        result = run()
    odds = {p.name: str(p.relative_to(root)) for p in root.rglob('*.odd') if 'chunks' not in p.parts}
    seen = set()
    try:
        mods = modules()
    except Exception:  # the diagnostics must never cost the user the output
        mods = []
    for module in mods:
        for e in getattr(module, 'ODD_UNSUPPORTED', []):
            odd = odds.get(e.get('odd') or '')
            # only the project's own ODDs: an inherited packaged ODD is not the user's to fix
            if not odd or e['reason'].startswith(_COMPAT_REASONS):
                continue
            key = (odd, e.get('line'), e['expression'])
            if key in seen:
                continue
            seen.add(key)
            _issues.append({'kind': 'compile', 'expression': e['expression'], 'message': e['reason'],
                            'element': e['element'], 'where': e['where'], 'model': e.get('model'),
                            'file': odd, 'line': e.get('line')})
    for hint in log.hints.values():
        _issues.append({'kind': 'hint', 'message': hint})
    for f in log.ordered_failures():
        odd, odd_line = _find_in_odds(root, odds.values(), f.expression)
        _issues.append({'kind': 'runtime', 'expression': f.expression,
                        'message': f'{f.code}: {f.message}' if f.code else f.message,
                        'element': f.element, 'count': f.count, 'odd': odd, 'oddLine': odd_line,
                        'file': _project_path(root, f.document) if f.document else None, 'line': f.line})
    return result


def _find_in_odds(root, odds, expression):
    """The project ODD and line an expression is written on, as best it can be found; (None, None) if not."""
    from xml.sax.saxutils import escape
    forms = {expression, escape(expression), escape(expression, {'"': '&quot;'}), escape(expression, {"'": '&apos;'})}
    for odd in odds:
        try:
            text = (root / odd).read_text(encoding='utf-8')
        except OSError:
            continue
        at = min((i for i in (text.find(f) for f in forms) if i >= 0), default=-1)
        if at >= 0:
            return odd, text.count('\n', 0, at) + 1
    return None, None


def xpath_problem(expr):
    """Why opm would skip expr, as its ODD compiler judges it; '' when it can run it.

    Unknown prefixes and tp: functions pass, as they do when the ODD is compiled:
    opm.toml or an extension module may supply them.
    """
    from opm.odd_compiler.expression_check import static_problem
    return static_problem(expr, {}) or ''


def xpath_issues():
    """The XPath problems of the last convert or chunk, as JSON."""
    return json.dumps(_issues)


def odd_trace(root, xml, mode):
    """Which ODD model handled each element of root/xml in output mode, from opm's JSON output.

    Returns JSON: {"odd": the ODD that rendered the document, relative to root
    when it is a project file, absolute otherwise, null for opm's packaged default;
    "records": [[line, col, element, model, behaviour, suppressed], ...] for the
    elements whose start tag opm could place in the file;
    "models": {"tei-p3": {"element": "p", "source": "teipublisher.odd", ...}, ...}}
    "source" names the ODD a model is inherited from; without it the model is the rendering ODD's own.
    """
    root = _use_project(root)
    project = Project.load(root / 'opm.toml')
    channel = 'web' if mode == 'chunk' else mode
    odd = _odd_for(project, root, xml, channel)
    output = project.transform(root / xml, mode='json' if channel == 'web' else f'json-{channel}', odd=odd)
    if isinstance(output, bytes):
        output = output.decode('utf-8', errors='replace')
    data = json.loads(output)
    records = []

    def walk(nodes):
        for node in nodes:
            if not isinstance(node, dict):
                continue
            if node.get('line'):
                records.append([node['line'], node.get('col') or 1, node.get('element'), node.get('model'),
                                node.get('behaviour'), bool(node.get('suppressed'))])
            walk(node.get('children') or [])

    walk(data.get('document') or [])
    return json.dumps({'odd': _project_path(root, odd), 'records': records, 'models': data.get('models') or {}})


def rendering_odd(root, xml, mode):
    """The ODD that renders root/xml in output mode, as odd_trace gives it; '' for opm's packaged default."""
    root = _use_project(root)
    project = Project.load(root / 'opm.toml')
    return _project_path(root, _odd_for(project, root, xml, 'web' if mode == 'chunk' else mode)) or ''


def _odd_for(project, root, xml, channel):
    """The first of opm.toml's odd_rules that matches root/xml, else the configured ODD; None for the packaged default."""
    if hasattr(project, 'odd_for_document'):
        odd = project.odd_for_document(root / xml, channel)
    else:  # an opm without odd_rules
        from opm.output_modes import output_mode
        odd = project.config.odd_for_type(output_mode(channel).name)
    if odd is None:
        return None
    return Path(odd) if Path(odd).is_absolute() else root / odd


def _project_path(root, path):
    """path relative to root when it is inside it, else absolute; None stays None."""
    if path is None:
        return None
    try:
        return str(Path(path).resolve().relative_to(root.resolve()))
    except ValueError:
        return str(path)


def _load_project(root):
    """Project.load, minus profile hooks this runtime cannot run.

    The pagefind package only launches a native pagefind binary, which a browser
    cannot execute, so the pagefind profile's after_chunking hook would fail the
    whole chunk run. Pages are written before the hooks run, so dropping the hook
    keeps the chunked preview working; only the search index is left out.
    """
    import importlib.util
    from dataclasses import replace
    project = Project.load(root / 'opm.toml')
    if importlib.util.find_spec('pagefind') is None:
        project._profiles = tuple(
            (replace(cfg, hooks={name: entries for name, entries in cfg.hooks.items()
                                 if not (cfg.name == 'pagefind' and name == 'after_chunking')}), path)
            for cfg, path in project._profiles
        )
    return project


def chunk(root, xml, out):
    """Chunk root/xml into HTML pages below out; returns the files written and the page to open first."""
    root = _use_project(root)
    project = _load_project(root)
    if not project.config.chunking:
        raise ValueError('This project has no [chunking] section in opm.toml, so there is nothing to chunk.')
    out = Path(out)
    _checked(root, lambda: project.chunk(root / xml, format='html', output_dir=out, overwrite=True),
             lambda: [project._load(r.module_path) for r in project.chunk_modules()])
    return _site(out)


def chunk_collection(root, folder, out, on_progress=None):
    """Chunk every XML file directly in root/folder, as `opm chunk <folder>` does.

    Each document gets a subfolder of out, and out/index.html lists them.
    on_progress is called with (document, documents, name, chunk, chunks),
    document counting from 1; chunks is 0 until the chunker knows it.
    """
    from opm.project import chunk_input_files
    root = _use_project(root)
    project = _load_project(root)
    if not project.config.chunking:
        raise ValueError('This project has no [chunking] section in opm.toml, so there is nothing to chunk.')
    source = root / folder if folder else root
    files = chunk_input_files(source)
    if not files:
        raise ValueError(f'There are no XML files directly in {folder or "the project folder"} to chunk.')
    current = [0, '']

    def on_document(position, path):
        current[:] = [position + 1, path.name]
        if on_progress:
            on_progress(position + 1, len(files), path.name, 0, 0)

    def on_chunk(done, total):
        if on_progress:
            on_progress(current[0], len(files), current[1], done, total)

    out = Path(out)
    project.chunk(source, format='html', output_dir=out, overwrite=True,
                  on_document=on_document, on_progress=on_chunk)
    return _site(out)


def page_site(root, mode, page, html, out):
    """Write html as out/page with the assets its template links, as `opm transform -o` does.

    Returns the site as JSON, or None when the mode's template declares no
    assets: then the page needs nothing beside it.
    """
    from opm.assets import copy_assets
    from opm.output_modes import output_mode
    from opm.transform import template_assets
    root = _use_project(root)
    project = Project.load(root / 'opm.toml')
    assets = template_assets(output_mode(mode), project.config)
    if not assets:
        return None
    reset_dir(out)
    (Path(out) / page).write_text(html, encoding='utf-8')
    copy_assets(project.root, assets, Path(out))
    site = json.loads(_site(Path(out)))
    site['landing'] = page
    return json.dumps(site)


def _site(out):
    """The files below out and the page to open first, as JSON."""
    files = sorted(str(p.relative_to(out)) for p in out.rglob('*') if p.is_file())
    # as `opm chunk --preview` does: the site index, else the first numbered page
    landing = 'index.html' if 'index.html' in files else next(
        (f for f in files if f.endswith('.html')), '')
    return json.dumps({'files': files, 'landing': landing})


class _NeedTei(Exception):
    """opm wants the TEI schema, which the page has to supply: there are no sockets here."""


def _no_download(url, dest, **_kwargs):
    raise _NeedTei(url)


def install_tei(gz):
    """Put the TEI schema (p5all.xml.gz, as bytes) where opm looks for its cached copy."""
    import gzip
    from opm.odd_schema import p5all_cache_path
    dest = p5all_cache_path()
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(gzip.decompress(bytes(gz)))


def document_odd(root, odd, out, on_progress=None):
    """Build the documentation site for root/odd below out, as `opm odd document` does.

    Returns the site as JSON, or {"needTei": true} when the ODD is merged onto
    TEI and the schema is not installed yet (see install_tei).
    """
    from opm import odd_schema
    from opm.document_site import build_document_site
    root = _use_project(root)
    odd_schema._download_file = _no_download
    try:
        compiled = odd_schema.compile_schema(root / odd)
    except _NeedTei:
        return json.dumps({'needTei': True})
    reset_dir(out)
    build_document_site(compiled, out, on_progress=on_progress)
    return _site(Path(out))


def packaged_odd_text(name):
    """Text of an ODD shipped with opm (e.g. teipublisher.odd), or None."""
    from opm.resources import packaged_odd
    try:
        return packaged_odd(name).read_text(encoding='utf-8')
    except FileNotFoundError:
        return None


def skeleton(kind, vocab):
    """The skeleton for a new file of kind (odd, css, html, print, typ, xml) in a vocab project.

    An ODD is the empty one `opm init` writes for vocab, inheriting from the
    vocabulary's stock ODD; its CSS is the matching empty stylesheet. A web,
    print or Typst template is a copy of opm's default one, a document the sample
    `opm init` writes. Returns JSON: the file's text, and the files beside it
    it needs, keyed by project path (none at present).
    """
    from opm.scaffold import _BASE_ODD, _resource_root, _scaffold_env
    if kind in ('odd', 'css'):
        # rendered as opm init renders them, from the vocabulary's base ODD
        base_odd, base_css, start, ns, example_ident = _BASE_ODD[vocab]
        text = _scaffold_env().get_template(f'odd/custom.{kind}.tpl').render(
            base_odd=base_odd, base_css=base_css, start=start,
            ns_attr='' if ns is None else f' ns="{ns}"', example_ident=example_ident)
    else:
        src = {
            'html': 'templates/default_document.html.tpl',
            'print': 'templates/default_print.html.tpl',
            'typ': 'templates/default_document.typ.tpl',
            'xml': f'scaffold/sample/{vocab}.xml',
        }[kind]
        text = _resource_root().joinpath(*src.split('/')).read_text(encoding='utf-8')
    return json.dumps({'text': text, 'extra': {}})


def project_vocabulary(root):
    """The vocabulary opm init made root for, from .opm/init.json; '' without one.

    opm 0.11 has no opm.update and writes no manifest: then '' too.
    """
    try:
        from opm.update import read_manifest
        manifest = read_manifest(Path(root))
    except Exception:
        return ''
    return str(manifest.options.get('vocabulary') or '') if manifest else ''
