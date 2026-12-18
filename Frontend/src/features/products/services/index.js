import { createService } from '../../../services/mockAdapter.js';
import categoryService from './categoryService.js';
import categoryServiceMock from './categoryServiceMock.js';
import productService from './productService.js';
import productServiceMock from './productServiceMock.js';

export const activeCategoryService = createService(
  categoryServiceMock,
  categoryService,
);
export const activeProductService = createService(
  productServiceMock,
  productService,
);
