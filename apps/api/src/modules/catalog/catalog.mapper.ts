import { type AttributeDto, type AttributeValueDto } from './dto/attribute.dto';
import {
  type AssignedAttributeDto,
  type CategoryAttributeDto,
  type CategoryAttributesDto,
} from './dto/category.dto';
import { type ProductDto } from './dto/product.dto';
import { type AttributeValue } from './entities/attribute-value.entity';
import { type Attribute } from './entities/attribute.entity';
import { type AttributeView } from './services/attributes.service';
import {
  type AssignmentView,
  type CategoryAttributesView,
} from './services/category-attributes.service';
import { type ProductView } from './services/product-view';

export function toProductDto(product: ProductView): ProductDto {
  return { ...product, axes: product.axes.map(toAssignedAttribute) };
}

function toAssignedAttribute(a: Attribute): AssignedAttributeDto {
  return {
    id: a.id,
    code: a.code,
    nameEn: a.nameEn,
    nameUr: a.nameUr,
    type: a.type,
    unit: a.unit,
    filterDisplay: a.filterDisplay,
    isActive: a.isActive,
  };
}

export function toAttributeDto(a: AttributeView): AttributeDto {
  return {
    ...toAssignedAttribute(a),
    sortOrder: a.sortOrder,
    valueCount: a.valueCount,
    categoryCount: a.categoryCount,
    version: a.version,
    createdAt: a.createdAt,
    updatedAt: a.updatedAt,
  };
}

export function toAttributeValueDto(v: AttributeValue): AttributeValueDto {
  return {
    id: v.id,
    code: v.code,
    labelEn: v.labelEn,
    labelUr: v.labelUr,
    colorHex: v.colorHex,
    numericValue: v.numericValue,
    isActive: v.isActive,
    version: v.version,
  };
}

function toCategoryAttribute(a: AssignmentView): CategoryAttributeDto {
  return {
    attribute: toAssignedAttribute(a.attribute),
    role: a.role,
    isRequired: a.isRequired,
    isFilterable: a.isFilterable,
  };
}

export function toCategoryAttributesDto(view: CategoryAttributesView): CategoryAttributesDto {
  return {
    version: view.version,
    own: view.own.map(toCategoryAttribute),
    inherited: view.inherited.map((a) => ({ ...toCategoryAttribute(a), from: a.from })),
  };
}
