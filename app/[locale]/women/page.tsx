import { CategoryPage, categoryMetadata, type CategoryProps } from '../_catalog/CategoryPage';

export function generateMetadata(props: CategoryProps) {
  return categoryMetadata('women', props);
}

export default function Page(props: CategoryProps) {
  return <CategoryPage {...props} category="women" />;
}
