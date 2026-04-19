/**
 * Cowork project metadata stored in the project index.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export interface CoworkProject {
  id: string;
  name: string;
  instructions?: string;
  createdAt: string;
}