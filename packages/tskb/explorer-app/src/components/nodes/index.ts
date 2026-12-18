import { BaseNodeRenderer, type NodeComponent, type NodeHandlers } from "./base";

/**
 * Factory: returns a NodeComponent for the given handlers.
 *
 * All node types share BaseNodeRenderer. To customise a type, create a subclass
 * and add a case here.
 */
export function createNodeRenderer(handlers: NodeHandlers): NodeComponent {
  return new BaseNodeRenderer(handlers);
}
