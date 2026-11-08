import type Anthropic from '@anthropic-ai/sdk'
import { SHAPE_HINTS, SHAPE_KINDS } from './shapeKinds.ts'
import { SEQUENCE_SYNTAX_HINT } from './sequence.ts'
import { MERMAID_FLOWCHART_HINT } from './mermaid.ts'
import { ERD_SYNTAX_HINT } from './erd.ts'

/**
 * Tool kanvas untuk AI Agent. Definisi ada di sini (dipakai server),
 * tapi dieksekusi di browser (src/agent/canvasTools.ts) karena state kanvas ada di sana.
 */
const COLOR_DESC = 'Hex color, e.g. #7c3aed (violet), #3b82f6 (blue), #06b6d4 (cyan), #10b981 (green/success), #f59e0b (amber/decision), #ef4444 (red/error), #ec4899 (pink), #64748b (slate). Sticky notes use light colors: #fde68a, #fbcfe8, #bbf7d0, #bfdbfe, #ddd6fe.'
const TREE_DESC = 'For type "tree": the folder/file structure as indented text, 2 spaces per level, folders end with "/", optional "# comment" after a name. Example: "src/\n  components/\n    Button.tsx\n  main.ts  # entry\npackage.json". Use a tree node whenever the user asks for a project / folder / directory structure.'
const API_SCHEMA = {
  type: 'object',
  description: 'For type "api": an API contract card for one HTTP endpoint. Use one api node per endpoint when the user asks for an API contract / spec / endpoint documentation; place several side by side or group them. On update, only the fields you pass are changed (responses replaces the whole list).',
  properties: {
    method: { type: 'string', enum: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'] },
    url: { type: 'string', description: 'Path or full URL; path params as {id}, e.g. "/api/v1/users/{id}".' },
    description: { type: 'string', description: 'Short purpose / auth notes (optional).' },
    headers: { type: 'string', description: 'One header per line "Key: value", optional "  # note". E.g. "Authorization: Bearer <token>\nContent-Type: application/json".' },
    query: { type: 'string', description: 'Query params, one per line "name: example  # note".' },
    body: { description: 'Request body example (JSON object or text). Omit for GET/DELETE.' },
    responses: {
      type: 'array',
      description: 'Every relevant status: the success one (200/201/204) plus typical errors (400 validation, 401, 403, 404, 409, 422, 500).',
      items: { type: 'object', properties: { status: { type: 'integer' }, description: { type: 'string' }, body: { description: 'Example response body (JSON object or text).' } }, required: ['status'] },
    },
  },
}
const LANGS = ['javascript', 'typescript', 'python', 'java', 'cpp', 'sql', 'html', 'css', 'json']
const SHAPES_ENUM = [...SHAPE_KINDS]
const EDGE_STYLE_PROPS = {
  line: { type: 'string', enum: ['step', 'straight', 'curve'], description: 'step = elbow (default), straight, curve' },
  dashed: { type: 'boolean', description: 'Dashed line, e.g. optional/async flow or annotation link' },
  arrow: { type: 'string', enum: ['end', 'both', 'none'], description: 'Arrowheads: end (default), both (two-way/sync), none (plain line)' },
  color: { type: 'string', description: 'Line hex color (default #8b93a7 grey)' },
  animated: { type: 'boolean', description: 'Animated flowing dashes (use sparingly, e.g. the main happy path)' },
}

export const AGENT_TOOLS: Anthropic.Beta.BetaTool[] = [
  {
    name: 'get_canvas',
    description: 'Read the full current canvas: every node (id, type, shape, label/text, code, language, color, position, size, selected; type "image" = an image the user placed, label is its file name; type "sequence" = a sequence diagram, `source` is its Mermaid text; type "frame" = a titled group, `contains` lists its member ids; type "swimlane" = a pool whose `lanes` list each lane label and its node ids; type "table" = an ERD table with `columns`; type "tree" = a folder/file structure, `tree` is its indented text; type "api" = an API contract, `api` holds method/url/headers/query/body/responses; edges with `relation` are ERD relations) and every edge (id, source, target, label). Call this before editing an existing diagram if the context you have may be stale.',
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'add_nodes',
    description:
      'Add one or more nodes to the canvas in a single call. Give every node a short, meaningful id (e.g. "start", "check_stock") so you can connect them afterwards with connect_nodes. Positions are optional: omit x/y and call auto_layout after connecting. Node types: "shape" (flowchart shape, see `shape`), "code" (syntax-highlighted code block), "text" (heading/free text), "sticky" (sticky note), "tree" (folder/file structure diagram, see `tree`), "api" (API contract card for one HTTP endpoint, see `api`).',
    eager_input_streaming: true,
    input_schema: {
      type: 'object',
      properties: {
        nodes: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string', description: 'Unique id, snake_case. Must not clash with existing ids.' },
              type: { type: 'string', enum: ['shape', 'code', 'text', 'sticky', 'tree', 'api'] },
              shape: { type: 'string', enum: SHAPES_ENUM, description: `Required when type is "shape". ${SHAPE_HINTS}.` },
              label: { type: 'string', description: 'Text for shape / text / sticky nodes. Keep shape labels short (max ~6 words).' },
              title: { type: 'string', description: 'Code block file name, e.g. "checkout.ts"; or the heading of a tree node.' },
              tree: { type: 'string', description: TREE_DESC },
              api: API_SCHEMA,
              code: { type: 'string', description: 'Source code for code blocks. Complete and runnable-looking, no placeholders.' },
              language: { type: 'string', enum: LANGS },
              color: { type: 'string', description: COLOR_DESC },
              font_size: { type: 'number', description: 'Font size for text nodes (default 24).' },
              x: { type: 'number' },
              y: { type: 'number' },
            },
            required: ['id', 'type'],
          },
        },
      },
      required: ['nodes'],
    },
  },
  {
    name: 'update_nodes',
    description: 'Change existing nodes. Only the fields you pass are changed. Use to rename, recolor, change shape, edit code or move a node (image nodes: move or rename via label).',
    eager_input_streaming: true,
    input_schema: {
      type: 'object',
      properties: {
        updates: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              label: { type: 'string' },
              title: { type: 'string' },
              code: { type: 'string' },
              language: { type: 'string', enum: LANGS },
              shape: { type: 'string', enum: SHAPES_ENUM },
              color: { type: 'string', description: COLOR_DESC },
              font_size: { type: 'number' },
              tree: { type: 'string', description: TREE_DESC },
              api: API_SCHEMA,
              x: { type: 'number' },
              y: { type: 'number' },
            },
            required: ['id'],
          },
        },
      },
      required: ['updates'],
    },
  },
  {
    name: 'delete_nodes',
    description: 'Delete nodes by id. Edges attached to them are removed too.',
    input_schema: { type: 'object', properties: { ids: { type: 'array', items: { type: 'string' } } }, required: ['ids'] },
  },
  {
    name: 'connect_nodes',
    description: 'Draw arrows between nodes. Label decision branches (e.g. "Ya" / "Tidak", or "Yes" / "No" matching the user\'s language).',
    input_schema: {
      type: 'object',
      properties: {
        edges: {
          type: 'array',
          items: {
            type: 'object',
            properties: { source: { type: 'string' }, target: { type: 'string' }, label: { type: 'string' }, ...EDGE_STYLE_PROPS },
            required: ['source', 'target'],
          },
        },
      },
      required: ['edges'],
    },
  },
  {
    name: 'update_edges',
    description: 'Change existing arrows (edge ids from get_canvas): label and/or style. Only the fields you pass are changed.',
    input_schema: {
      type: 'object',
      properties: {
        updates: {
          type: 'array',
          items: { type: 'object', properties: { id: { type: 'string' }, label: { type: 'string' }, ...EDGE_STYLE_PROPS }, required: ['id'] },
        },
      },
      required: ['updates'],
    },
  },
  {
    name: 'delete_edges',
    description: 'Delete arrows by edge id (from get_canvas).',
    input_schema: { type: 'object', properties: { ids: { type: 'array', items: { type: 'string' } } }, required: ['ids'] },
  },
  {
    name: 'add_sequence',
    description: `Add a UML sequence diagram (participants with lifelines and time-ordered messages) as one node. Use it for interactions between actors/systems over time: API calls, auth/OAuth flows, request/response between services, event/queue flows. Write it in ${SEQUENCE_SYNTAX_HINT}\nThe node's id can be connected to other nodes with connect_nodes. Omit x/y to place it below the existing content (auto_layout puts it beside a flowchart).`,
    eager_input_streaming: true,
    input_schema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Unique node id, snake_case, e.g. "login_sequence".' },
        source: { type: 'string', description: 'The diagram in the Mermaid sequenceDiagram syntax described above.' },
        color: { type: 'string', description: COLOR_DESC },
        x: { type: 'number' },
        y: { type: 'number' },
      },
      required: ['id', 'source'],
    },
  },
  {
    name: 'update_sequence',
    description: 'Replace the content of an existing sequence diagram node. get_canvas returns its current `source`; send the full edited source back (same syntax as add_sequence). Optionally change its color.',
    eager_input_streaming: true,
    input_schema: {
      type: 'object',
      properties: { id: { type: 'string' }, source: { type: 'string' }, color: { type: 'string', description: COLOR_DESC } },
      required: ['id', 'source'],
    },
  },
  {
    name: 'align_nodes',
    description: 'Line nodes up or space them evenly, without moving anything else. left/hcenter/right align on the x axis, top/vcenter/bottom on the y axis (relative to the bounding box of the given nodes); distribute-h / distribute-v make the gaps between 3+ nodes equal. Frames move together with their members. Use for small manual tidy-ups; use auto_layout to re-arrange a whole diagram.',
    input_schema: {
      type: 'object',
      properties: {
        ids: { type: 'array', items: { type: 'string' }, description: 'At least 2 node ids (3 for distribute).' },
        mode: { type: 'string', enum: ['left', 'hcenter', 'right', 'top', 'vcenter', 'bottom', 'distribute-h', 'distribute-v'] },
      },
      required: ['ids', 'mode'],
    },
  },
  {
    name: 'update_table',
    description: 'Change an ERD table: rename, recolor, and/or replace its full column list (in order). Columns are matched by name, so relations attached to columns that keep their name stay connected; relations on removed columns are deleted.',
    input_schema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        name: { type: 'string' },
        color: { type: 'string', description: COLOR_DESC },
        columns: {
          type: 'array',
          items: {
            type: 'object',
            properties: { name: { type: 'string' }, type: { type: 'string' }, pk: { type: 'boolean' }, fk: { type: 'boolean' }, unique: { type: 'boolean' }, nullable: { type: 'boolean' } },
            required: ['name', 'type'],
          },
        },
      },
      required: ['id'],
    },
  },
  {
    name: 'relate_tables',
    description: 'Add ERD relations between tables, drawn with crow\'s-foot notation. Usually from the child table\'s FK column to the parent\'s PK column with cardinality "n-1" (many children → one parent); "1-1", "1-n", "n-n" also allowed (source end first). Column names are optional (omit for a table-level relation). The source column is marked FK.',
    input_schema: {
      type: 'object',
      properties: {
        relations: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              from: { type: 'string', description: 'Source table node id' }, from_column: { type: 'string' },
              to: { type: 'string', description: 'Target table node id' }, to_column: { type: 'string' },
              cardinality: { type: 'string', enum: ['1-1', '1-n', 'n-1', 'n-n'] },
              optional: { type: 'boolean', description: 'The source side may have no match (drawn with a circle).' },
              label: { type: 'string' },
            },
            required: ['from', 'to'],
          },
        },
      },
      required: ['relations'],
    },
  },
  {
    name: 'add_swimlane',
    description: 'Create a swimlane diagram (pool with lanes) around existing nodes: one lane per role, department or system ("who does what"). Each lane lists the node ids it owns; nodes are moved into their lane and the pool is laid out so the flow runs along the lanes while every node stays in its own lane. horizontal = lanes stacked as rows with the flow left→right (default); vertical = lanes as columns with the flow top→bottom. Typical: add_nodes → connect_nodes → add_swimlane (no auto_layout needed for the nodes inside).',
    input_schema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Pool id, snake_case, e.g. "order_process".' },
        title: { type: 'string', description: 'Process name shown in the pool header.' },
        orientation: { type: 'string', enum: ['horizontal', 'vertical'] },
        color: { type: 'string', description: COLOR_DESC },
        lanes: {
          type: 'array',
          items: { type: 'object', properties: { label: { type: 'string' }, nodes: { type: 'array', items: { type: 'string' } } }, required: ['label', 'nodes'] },
        },
        x: { type: 'number' },
        y: { type: 'number' },
      },
      required: ['id', 'lanes'],
    },
  },
  {
    name: 'update_swimlane',
    description: 'Change an existing swimlane: title, orientation, colour, and/or the full list of lanes (labels + node ids per lane, in order; lanes are matched by position). Re-lays out the pool. get_canvas lists the current lanes and their nodes.',
    input_schema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        title: { type: 'string' },
        orientation: { type: 'string', enum: ['horizontal', 'vertical'] },
        color: { type: 'string', description: COLOR_DESC },
        lanes: {
          type: 'array',
          items: { type: 'object', properties: { label: { type: 'string' }, nodes: { type: 'array', items: { type: 'string' } } }, required: ['label', 'nodes'] },
        },
      },
      required: ['id'],
    },
  },
  {
    name: 'group_nodes',
    description: 'Wrap nodes in a titled frame (group), e.g. per layer, service, swimlane or phase. The frame is drawn behind its members, moves them along when dragged, and auto_layout keeps its members together inside it. Frames can nest (pass a frame id as a member). Deleting a frame with delete_nodes keeps its members. Rename with update_nodes (label). Best called after auto_layout or with nodes that are already near each other; call auto_layout again afterwards to tidy.',
    input_schema: {
      type: 'object',
      properties: {
        ids: { type: 'array', items: { type: 'string' }, description: 'Node ids to put in the group.' },
        label: { type: 'string', description: 'Frame title, e.g. "Backend".' },
        color: { type: 'string', description: COLOR_DESC },
        id: { type: 'string', description: 'Optional frame id, snake_case.' },
      },
      required: ['ids'],
    },
  },
  {
    name: 'import_mermaid',
    description: `Create a whole diagram from text in one call, placed to the right of existing content (or at x/y): Mermaid "flowchart"/"graph", "sequenceDiagram", "erDiagram", or SQL DDL (CREATE TABLE … — becomes an ERD with tables, columns and FK relations attached to their columns). Prefer it for a NEW flowchart with many nodes, for database schemas / ERDs, or when the user pastes Mermaid or SQL. Mermaid ids become node ids (renamed if taken, see the result); tables get ids like "tbl_users". ${MERMAID_FLOWCHART_HINT}\n${ERD_SYNTAX_HINT}`,
    eager_input_streaming: true,
    input_schema: {
      type: 'object',
      properties: {
        source: { type: 'string', description: 'Mermaid source ("flowchart TD", "graph LR", "sequenceDiagram", "erDiagram") or SQL CREATE TABLE statements.' },
        x: { type: 'number' },
        y: { type: 'number' },
      },
      required: ['source'],
    },
  },
  {
    name: 'auto_layout',
    description: 'Tidy the whole diagram automatically (layered layout). Connected nodes are arranged as a flowchart; unconnected nodes such as code blocks and notes are stacked to the right. Call after adding/connecting nodes.',
    input_schema: { type: 'object', properties: { direction: { type: 'string', enum: ['TB', 'LR'], description: 'TB = top-to-bottom (default), LR = left-to-right.' } } },
  },
  {
    name: 'clear_canvas',
    description: 'Remove everything from the canvas. Only use when the user asks to start over.',
    input_schema: { type: 'object', properties: {} },
  },
]
