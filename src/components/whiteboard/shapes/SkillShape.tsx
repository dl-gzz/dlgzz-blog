import { BaseBoxShapeUtil, HTMLContainer, type TLBaseShape } from 'tldraw';

interface SkillShapeProps {
  w: number;
  h: number;
  skillId: string;
  name: string;
  description: string;
}

type SkillShape = TLBaseShape<'skill', SkillShapeProps>;

export class SkillShapeUtil extends BaseBoxShapeUtil<SkillShape> {
  static override type = 'skill' as const;

  override canEdit() {
    return false;
  }

  override getDefaultProps(): SkillShapeProps {
    return {
      w: 400,
      h: 520,
      skillId: '',
      name: '',
      description: '',
    };
  }

  // Retain the old shape schema for saved tldraw boards only.
  override component() {
    return <HTMLContainer>历史工具卡片 · 此功能已下线</HTMLContainer>;
  }

  override indicator(shape: SkillShape) {
    return <rect width={shape.props.w} height={shape.props.h} rx={12} />;
  }
}
